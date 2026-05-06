import { Dimension, Vector3, system, Entity, world } from "@minecraft/server";
import { AnimParamKeys, AnimParams, DEFAULT_ITEM } from "./constants";

export class YBBD {
  static async generate(
    dimension: Dimension,
    location: Vector3,
    params: AnimParams,
    item = DEFAULT_ITEM,
    tag?: string,
  ) {
    const entity = dimension.spawnEntity("fox" as any, location);
    if (tag) entity.addTag(tag);
    await system.waitTicks(2);

    YBBD.editAnimation(entity, params);
    YBBD.editItem(entity, item);

    return entity;
  }

  static editAnimation(entity: Entity, params: AnimParams) {
    if (entity.typeId !== "minecraft:fox") return;

    const item = params.item;
    if (item) {
      this.editItem(entity, item);
      delete params.item;
    }

    for (const [key, value] of Object.entries(params)) {
      entity.setProperty("yb:" + key, value);
    }
  }

  static editItem(entity: Entity, item: string) {
    try {
      entity.runCommand("replaceitem entity @s slot.weapon.mainhand 0 " + item);
    } catch (e) {
      throw new Error(
        `Failed to set item, please check if the item ID is correct: >>${item}<<`,
      );
    }
    entity.setDynamicProperty("yb:item", item);
  }

  static refresh(entity: Entity) {
    if (entity.typeId !== "minecraft:fox") return;
    entity.runCommand("function setup");
    const item = entity.getDynamicProperty("yb:item");
    if (item) YBBD.editItem(entity, item as string);
  }

  static remove(entity: Entity) {
    if (entity.typeId !== "minecraft:fox") return;
    entity.remove();
  }

  static getParams(entity: Entity): AnimParams {
    const params: AnimParams = {};
    if (entity.typeId !== "minecraft:fox") return params;

    for (const key of AnimParamKeys) {
      if (key === "item") continue;
      const value = entity.getProperty("yb:" + key);
      if (typeof value === "number") {
        (params as any)[key] = value;
      }
    }

    const item = entity.getDynamicProperty("yb:item");
    if (item) params.item = item as string;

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
