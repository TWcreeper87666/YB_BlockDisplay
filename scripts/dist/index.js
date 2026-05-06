import { CommandPermissionLevel, EntityComponentTypes, EquipmentSlot, system, world, } from "@minecraft/server";
import { YBBD } from "./YBBD";
import { parseParams } from "./commands";
import { ModalFormData } from "@minecraft/server-ui";
import { EXTRA_SCALE } from "./constants";
world.afterEvents.worldLoad.subscribe(() => {
    YBBD.refreshAll();
});
world.afterEvents.entitySpawn.subscribe(async ({ entity, cause }) => {
    if (entity.typeId !== "minecraft:fox")
        return;
    YBBD.editItem(entity, "stone");
    await system.waitTicks(2);
    YBBD.refresh(entity);
});
world.afterEvents.entityLoad.subscribe(async ({ entity }) => {
    if (entity.typeId !== "minecraft:fox")
        return;
    await system.waitTicks(2);
    YBBD.refresh(entity);
});
const editorMap = new Map();
const targetMap = new Map();
const spawningSet = new Set();
world.afterEvents.itemUse.subscribe(async ({ source, itemStack }) => {
    if (source.commandPermissionLevel < CommandPermissionLevel.Admin)
        return;
    if (itemStack?.typeId !== "ybbd:editor")
        return;
    const target = targetMap.get(source.id);
    if (target && target.isValid) {
        form_edit(source, target);
    }
    else {
        source.sendMessage("§c未鎖定任何目標");
    }
});
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        const playerId = player.id;
        if (player.commandPermissionLevel < CommandPermissionLevel.Admin)
            continue;
        const item = player
            .getComponent(EntityComponentTypes.Equippable)
            ?.getEquipment(EquipmentSlot.Mainhand);
        const holdsEntityItem = item?.typeId === "ybbd:editor";
        let closestTarget;
        if (holdsEntityItem) {
            // 計算玩家視角前方 1 格的位置
            const headLoc = player.getHeadLocation();
            const viewDir = player.getViewDirection();
            const targetPos = {
                x: headLoc.x + viewDir.x,
                y: headLoc.y + viewDir.y,
                z: headLoc.z + viewDir.z,
            };
            // 尋找附近的 bd entity
            const nearbyEntities = player.dimension.getEntities({
                type: "fox",
                location: targetPos,
                closest: 1,
                propertyOptions: [{ propertyId: "yb:editor", value: false }],
            });
            closestTarget = nearbyEntities[0];
        }
        const editor = editorMap.get(playerId);
        if (holdsEntityItem && closestTarget) {
            if (!editor || !editor.isValid) {
                // 有目標且未產生預覽實體時，自動生成
                if (!spawningSet.has(playerId)) {
                    spawningSet.add(playerId);
                    YBBD.generate(player.dimension, closestTarget.location, { scale: 0.5 }, "yellow_stained_glass", "ybbd:editor").then((newEditor) => {
                        if (newEditor.isValid) {
                            newEditor.setProperty("yb:editor", true);
                            editorMap.set(playerId, newEditor);
                        }
                        spawningSet.delete(playerId);
                    });
                }
            }
            else {
                targetMap.set(playerId, closestTarget);
                const previousTargetId = editor.getDynamicProperty("yb:target_id");
                const currentTargetId = closestTarget.id;
                if (currentTargetId !== previousTargetId) {
                    editor.setDynamicProperty("yb:target_id", currentTargetId);
                    // 複製目標的參數，並套用至 editor，使其覆蓋在目標上
                    const targetParams = YBBD.getParams(closestTarget);
                    const editorParams = { ...targetParams };
                    delete editorParams.item;
                    editorParams.scale += EXTRA_SCALE;
                    YBBD.editAnimation(editor, editorParams);
                }
                editor.teleport(closestTarget.location);
            }
        }
        else {
            // 未手持物品或沒有對準目標時，刪除預覽並清除綁定
            if (editor && editor.isValid)
                editor.remove();
            editorMap.delete(playerId);
            targetMap.delete(playerId);
        }
    }
    // 檢查並清理因斷線而離開 getAllPlayers() 的玩家殘留資料
    for (const playerId of editorMap.keys()) {
        const player = world.getEntity(playerId);
        if (!player || !player.isValid) {
            const editor = editorMap.get(playerId);
            if (editor && editor.isValid)
                editor.remove();
            editorMap.delete(playerId);
            targetMap.delete(playerId);
            spawningSet.delete(playerId);
        }
    }
});
async function form_edit(player, target) {
    const form = new ModalFormData().title("Block Display Editor");
    const params = YBBD.getParams(target);
    const getGroupStr = (keys) => keys
        .filter((k) => params[k] !== undefined)
        .map((k) => `${k}=${params[k]}`)
        .join(";");
    form.textField("Position (pos)", "", {
        defaultValue: getGroupStr(["xpos", "ypos", "zpos"]),
    });
    form.textField("Rotation (rot)", "", {
        defaultValue: getGroupStr(["xrot", "yrot", "zrot"]),
    });
    form.textField("Scale (scale)", "", {
        defaultValue: getGroupStr(["scale", "xzscale", "yscale"]),
    });
    form.textField("Base Position (basepos)", "", {
        defaultValue: getGroupStr(["xbasepos", "ybasepos", "zbasepos"]),
    });
    form.textField("Item (item)", "", { defaultValue: getGroupStr(["item"]) });
    form.toggle("Copy");
    const { canceled, formValues } = await form.show(player);
    if (canceled || !formValues)
        return;
    const combinedParamsStr = formValues
        .filter((v) => typeof v === "string" && v.trim() !== "")
        .join(";");
    try {
        const newParams = parseParams(combinedParamsStr);
        YBBD.editAnimation(target, newParams);
        const editor = editorMap.get(player.id);
        if (editor && editor.isValid) {
            const editorParams = { ...newParams };
            delete editorParams.item;
            editorParams.scale += EXTRA_SCALE;
            YBBD.editAnimation(editor, editorParams);
        }
        if (formValues[5]) {
            new ModalFormData()
                .title("Copy Parameters")
                .textField("Parameters", "", { defaultValue: combinedParamsStr })
                .show(player);
        }
    }
    catch (e) {
        player.sendMessage(`§c${e.message}`);
    }
}
