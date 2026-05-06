import { system, world } from "@minecraft/server";
import { AnimParamKeys, DEFAULT_ITEM } from "./constants";
export class YBBD {
    static async generate(dimension, location, params, item = DEFAULT_ITEM, tag) {
        const entity = dimension.spawnEntity("fox", location);
        if (tag)
            entity.addTag(tag);
        await system.waitTicks(2);
        YBBD.editAnimation(entity, params);
        YBBD.editItem(entity, item);
        return entity;
    }
    static editAnimation(entity, params) {
        if (entity.typeId !== "minecraft:fox")
            return;
        const item = params.item;
        if (item) {
            this.editItem(entity, item);
            delete params.item;
        }
        for (const [key, value] of Object.entries(params)) {
            entity.setProperty("yb:" + key, value);
        }
    }
    static editItem(entity, item) {
        try {
            entity.runCommand("replaceitem entity @s slot.weapon.mainhand 0 " + item);
        }
        catch (e) {
            throw new Error(`Failed to set item, please check if the item ID is correct: >>${item}<<`);
        }
        entity.setDynamicProperty("yb:item", item);
    }
    static refresh(entity) {
        if (entity.typeId !== "minecraft:fox")
            return;
        entity.runCommand("function setup");
        const item = entity.getDynamicProperty("yb:item");
        if (item)
            YBBD.editItem(entity, item);
    }
    static remove(entity) {
        if (entity.typeId !== "minecraft:fox")
            return;
        entity.remove();
    }
    static getParams(entity) {
        const params = {};
        if (entity.typeId !== "minecraft:fox")
            return params;
        for (const key of AnimParamKeys) {
            if (key === "item")
                continue;
            const value = entity.getProperty("yb:" + key);
            if (typeof value === "number") {
                params[key] = value;
            }
        }
        const item = entity.getDynamicProperty("yb:item");
        if (item)
            params.item = item;
        return params;
    }
    static refreshAll(dimension = world.getDimension("overworld")) {
        dimension.runCommand("execute as @e[type=fox] run function setup");
        dimension
            .getEntities({
            type: "fox",
            propertyOptions: [{ propertyId: "yb:editor", value: true }],
        })
            .forEach((e) => e.remove());
    }
}
