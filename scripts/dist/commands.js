import { system, world, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, } from "@minecraft/server";
import { COMMAND_PREFIX, MAX_EXPRESSION_CACHE_SIZE, } from "./constants";
import { YBBD } from "./YBBD";
const globalObjCache = new Map();
const expressionCache = new Map();
function evaluateMath(expression) {
    expression = expression.replace(/\s+/g, "");
    if (expressionCache.has(expression)) {
        return expressionCache.get(expression);
    }
    let pos = 0;
    // Handles ternary operator: condition ? true_val : false_val
    function parseTernary() {
        let value = parseComparison();
        if (pos < expression.length && expression[pos] === "?") {
            pos++;
            const trueExpr = parseTernary();
            if (pos >= expression.length || expression[pos] !== ":") {
                throw new Error("Missing ':' in ternary operator");
            }
            pos++;
            const falseExpr = parseTernary();
            value = value !== 0 ? trueExpr : falseExpr;
        }
        return value;
    }
    // Handles comparison operators: >, <, >=, <=, ==, !=
    function parseComparison() {
        let left = parseExpression();
        // Note: Chained comparisons like `a > b > c` are evaluated left-to-right,
        // which means `(a > b) > c`. The result of `a > b` is 1 (true) or 0 (false).
        while (pos < expression.length) {
            const opMatch = expression.slice(pos).match(/^(>=|<=|==|!=|>|<)/);
            if (!opMatch)
                break;
            const op = opMatch[0];
            pos += op.length;
            const right = parseExpression();
            switch (op) {
                case ">":
                    left = left > right ? 1 : 0;
                    break;
                case "<":
                    left = left < right ? 1 : 0;
                    break;
                case ">=":
                    left = left >= right ? 1 : 0;
                    break;
                case "<=":
                    left = left <= right ? 1 : 0;
                    break;
                case "==":
                    left = left == right ? 1 : 0;
                    break;
                case "!=":
                    left = left != right ? 1 : 0;
                    break;
            }
        }
        return left;
    }
    // Handles addition and subtraction
    function parseExpression() {
        let value = parseTerm();
        while (pos < expression.length) {
            const char = expression[pos];
            if (char === "+") {
                pos++;
                value += parseTerm();
            }
            else if (char === "-") {
                pos++;
                value -= parseTerm();
            }
            else
                break;
        }
        return value;
    }
    // Handles multiplication, division, and modulus
    function parseTerm() {
        let value = parseFactor();
        while (pos < expression.length) {
            const char = expression[pos];
            if (char === "*") {
                pos++;
                value *= parseFactor();
            }
            else if (char === "/") {
                pos++;
                value /= parseFactor();
            }
            else if (char === "%") {
                pos++;
                value %= parseFactor();
            }
            else
                break;
        }
        return value;
    }
    // Handles numbers, parentheses, unary operators, and functions
    function parseFactor() {
        if (pos >= expression.length)
            throw new Error("Unexpected end of expression");
        const char = expression[pos];
        if (char === "+") {
            pos++;
            return parseFactor();
        }
        if (char === "-") {
            pos++;
            return -parseFactor();
        }
        if (char === "(") {
            pos++;
            const value = parseTernary();
            if (expression[pos] === ")")
                pos++; // 缺少右括號時強制報錯
            else
                throw new Error("Missing ')' in expression");
            return value;
        }
        // 支援解析 Math.xxx()
        const mathFuncMatch = expression.slice(pos).match(/^Math\.([a-zA-Z]+)\(/);
        if (mathFuncMatch) {
            const funcName = mathFuncMatch[1];
            pos += mathFuncMatch[0].length;
            const args = [];
            if (expression[pos] !== ")") {
                args.push(parseTernary());
                while (expression[pos] === ",") {
                    pos++;
                    args.push(parseTernary());
                }
            }
            if (expression[pos] === ")")
                pos++; // Math 函式缺少右括號時強制報錯
            else
                throw new Error("Missing ')' for Math function call");
            const func = Math[funcName];
            if (typeof func === "function")
                return func(...args);
            throw new Error(`Unknown Math function: ${funcName}`);
        }
        // 支援解析數字包含小數點與科學記號
        const numMatch = expression
            .slice(pos)
            .match(/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i);
        if (numMatch) {
            pos += numMatch[0].length;
            return parseFloat(numMatch[0]);
        }
        throw new Error("Unexpected token or invalid number format");
    }
    try {
        const result = parseTernary(); // The main parsing starts here
        if (pos !== expression.length) {
            // If there are unparsed characters at the end
            const remaining = expression.slice(pos);
            throw new Error(`Unexpected characters at end of expression: '${remaining}'`);
        }
        // 將不包含隨機數的結果存入快取
        if (!expression.includes("random")) {
            if (expressionCache.size >= MAX_EXPRESSION_CACHE_SIZE) {
                expressionCache.clear(); // 避免動態分數產生過多不同的字串導致記憶體流失
            }
            expressionCache.set(expression, result);
        }
        return result;
    }
    catch (e) {
        // Catch the specific error
        // 當解析錯誤時，在錯誤發生的位置(pos)標上 >> <<
        const before = expression.slice(0, pos);
        const errorChar = pos < expression.length ? expression[pos] : " ";
        const after = pos < expression.length ? expression.slice(pos + 1) : ""; // If errorChar is ' ', then after is empty
        const originalErrorMessage = e.message ? e.message + "   " : ""; // Include original message if present
        throw new Error(`${originalErrorMessage}${before}>>${errorChar}<<${after}`);
    }
}
function getScoreboardObjective(objective, createIfNotExists = false) {
    let obj = globalObjCache.get(objective);
    if (obj && !obj.isValid) {
        globalObjCache.delete(objective);
        obj = undefined;
    }
    if (!obj) {
        obj = world.scoreboard.getObjective(objective);
        if (!obj && createIfNotExists) {
            obj = world.scoreboard.addObjective(objective, objective);
        }
        if (obj) {
            globalObjCache.set(objective, obj);
        }
    }
    return obj;
}
function replaceScoreboardVariables(value) {
    return value.replace(/\{([^,]+),([^}]+)\}/g, (match, objectiveRaw, nameRaw) => {
        const objective = objectiveRaw.trim();
        const name = nameRaw.trim();
        const obj = getScoreboardObjective(objective);
        if (!obj)
            throw new Error(`Scoreboard objective ${objective} not found`);
        try {
            const score = obj.getScore(name);
            if (score === undefined)
                throw new Error();
            return score.toString();
        }
        catch (e) {
            throw new Error(`${name} not found in scoreboard objective ${objective}`);
        }
    });
}
export function parseParams(paramsStr) {
    const params = {};
    const pairs = paramsStr.split(";");
    for (const pair of pairs) {
        if (!pair.trim())
            continue;
        const parts = pair.split("=");
        const key = parts.shift()?.trim();
        let value = parts.join("=").trim();
        if (key && value) {
            // 1. 將 {objective,name} 替換為記分板的分數
            value = replaceScoreboardVariables(value);
            // 2. 轉換數學函式 (例如 math.abs 轉為 Math.abs)
            value = value.replace(/math\./gi, "Math.");
            let finalValue;
            if (key === "item") {
                finalValue = value;
            }
            else {
                // 3. 嚴格數學運算解析
                try {
                    finalValue = evaluateMath(value);
                }
                catch (e) {
                    throw new Error(`Property '${key}' contains an invalid mathematical expression or value:\n${e.message}`);
                }
            }
            params[key] = finalValue;
        }
    }
    return params;
}
system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    const getTargets = (dimension, location, count = 1, tag) => {
        const query = {
            type: "fox",
            location,
            closest: count,
            propertyOptions: [{ propertyId: "yb:editor", value: false }],
        };
        if (tag)
            query.tags = [tag];
        const entities = dimension.getEntities(query);
        if (entities.length === 0)
            throw new Error("No matching entities found");
        return entities;
    };
    const getInfo = (origin, location) => {
        const dimension = origin.sourceBlock?.dimension ??
            origin.sourceEntity?.dimension ??
            world.getDimension("overworld");
        location = location ??
            origin.sourceBlock?.location ??
            origin.sourceEntity?.location ?? { x: 0, y: 0, z: 0 };
        return { dimension, location };
    };
    customCommandRegistry.registerCommand({
        name: COMMAND_PREFIX + "generate",
        description: "§eGenerates a block display entity",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        mandatoryParameters: [
            { name: "location", type: CustomCommandParamType.Location },
        ],
        optionalParameters: [
            { name: "params", type: CustomCommandParamType.String },
            { name: "item", type: CustomCommandParamType.ItemType },
            { name: "tag", type: CustomCommandParamType.String },
        ],
    }, (origin, location, params, item, tag) => {
        const { dimension } = getInfo(origin);
        try {
            const parsedParams = params ? parseParams(params) : {};
            system.run(() => {
                YBBD.generate(dimension, location, parsedParams, item?.id, tag);
            });
            return { status: CustomCommandStatus.Success };
        }
        catch (e) {
            return { status: CustomCommandStatus.Failure, message: e.message };
        }
    });
    customCommandRegistry.registerCommand({
        name: COMMAND_PREFIX + "edit",
        description: "§dEdits block display entities using a parameter string",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        mandatoryParameters: [
            { name: "params", type: CustomCommandParamType.String },
        ],
        optionalParameters: [
            { name: "count", type: CustomCommandParamType.Integer },
            { name: "tag", type: CustomCommandParamType.String },
            { name: "location", type: CustomCommandParamType.Location },
        ],
    }, (origin, params, count, tag, _location) => {
        const { dimension, location } = getInfo(origin, _location);
        try {
            const parsedParams = parseParams(params);
            const targets = getTargets(dimension, location, count, tag);
            system.run(() => {
                try {
                    for (const target of targets) {
                        YBBD.editAnimation(target, parsedParams);
                    }
                }
                catch (e) {
                    const player = origin.sourceEntity;
                    if (player) {
                        player?.sendMessage(`§c${e.message}`);
                    }
                    else {
                        console.error(e.message);
                    }
                }
            });
            return { status: CustomCommandStatus.Success };
        }
        catch (e) {
            return { status: CustomCommandStatus.Failure, message: e.message };
        }
    });
    customCommandRegistry.registerCommand({
        name: COMMAND_PREFIX + "remove",
        description: "§cDeletes block display entities",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        optionalParameters: [
            { name: "count", type: CustomCommandParamType.Integer },
            { name: "tag", type: CustomCommandParamType.String },
            { name: "location", type: CustomCommandParamType.Location },
        ],
    }, (origin, count, tag, _location) => {
        const { dimension, location } = getInfo(origin, _location);
        try {
            const targets = getTargets(dimension, location, count, tag);
            system.run(() => {
                for (const target of targets)
                    YBBD.remove(target);
            });
        }
        catch (e) {
            return { status: CustomCommandStatus.Failure, message: e.message };
        }
        return { status: CustomCommandStatus.Success };
    });
    customCommandRegistry.registerCommand({
        name: COMMAND_PREFIX + "tp",
        description: "§6Teleports block display entities to a location",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        mandatoryParameters: [
            { name: "destination", type: CustomCommandParamType.Location },
        ],
        optionalParameters: [
            { name: "count", type: CustomCommandParamType.Integer },
            { name: "tag", type: CustomCommandParamType.String },
            { name: "source", type: CustomCommandParamType.Location },
        ],
    }, (origin, destination, count, tag, source) => {
        const { dimension, location: sourceLocation } = getInfo(origin, source);
        try {
            const targets = getTargets(dimension, sourceLocation, count, tag);
            system.run(() => {
                for (const target of targets) {
                    target.teleport(destination);
                }
            });
            return {
                status: CustomCommandStatus.Success,
                message: `Teleported ${targets.length} entity(s) to ${destination.x.toFixed(2)}, ${destination.y.toFixed(2)}, ${destination.z.toFixed(2)}`,
            };
        }
        catch (e) {
            return { status: CustomCommandStatus.Failure, message: e.message };
        }
    });
    customCommandRegistry.registerCommand({
        name: COMMAND_PREFIX + "view",
        description: "§3Views information about a block display entity",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        optionalParameters: [
            { name: "tag", type: CustomCommandParamType.String },
            { name: "location", type: CustomCommandParamType.Location },
        ],
    }, (origin, tag, _location) => {
        const { dimension, location } = getInfo(origin, _location);
        try {
            const [target] = getTargets(dimension, location, 1, tag);
            const loc = target.location;
            const tags = target.getTags().join(", ") || "None";
            const params = YBBD.getParams(target);
            const paramEntries = Object.entries(params);
            let message = `§e--- YB Block Display Info ---\n§bLocation: §f${loc.x.toFixed(2)}, ${loc.y.toFixed(2)}, ${loc.z.toFixed(2)}\n§bTags: §f${tags}\n§dParams:\n`;
            message +=
                paramEntries.length > 0
                    ? paramEntries
                        .map(([key, value]) => `§a${key}: §f${value}`)
                        .join(", ")
                    : "  §7No custom parameters found.";
            message += "\n§e---------------------------";
            const player = origin.sourceEntity;
            player?.sendMessage(message);
            return { status: CustomCommandStatus.Success, message };
        }
        catch (e) {
            return { status: CustomCommandStatus.Failure, message: e.message };
        }
    });
    customCommandRegistry.registerCommand({
        name: COMMAND_PREFIX + "refresh",
        description: "§aRefreshes the block display entities",
        permissionLevel: CommandPermissionLevel.GameDirectors,
    }, (origin) => {
        const { dimension } = getInfo(origin);
        system.run(() => YBBD.refreshAll(dimension));
        return { status: CustomCommandStatus.Success };
    });
    customCommandRegistry.registerCommand({
        name: COMMAND_PREFIX + "setscore",
        description: "§9Calculates a mathematical expression and sets it to a scoreboard",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        mandatoryParameters: [
            { name: "objective", type: CustomCommandParamType.String },
            { name: "name", type: CustomCommandParamType.String },
            { name: "expression", type: CustomCommandParamType.String },
        ],
    }, (origin, objective, name, expression) => {
        try {
            let value = replaceScoreboardVariables(expression);
            value = value.replace(/math\./gi, "Math.");
            const result = evaluateMath(value);
            const finalScore = Math.round(result);
            system.run(() => {
                const targetObj = getScoreboardObjective(objective, true);
                if (targetObj) {
                    targetObj.setScore(name, finalScore);
                }
            });
            return {
                status: CustomCommandStatus.Success,
                message: `Set score ${name} in ${objective} to ${finalScore}`,
            };
        }
        catch (e) {
            return { status: CustomCommandStatus.Failure, message: e.message };
        }
    });
    customCommandRegistry.registerCommand({
        name: COMMAND_PREFIX + "help",
        description: "§bShows help information and available parameters",
        permissionLevel: CommandPermissionLevel.Admin,
        optionalParameters: [
            { name: "english", type: CustomCommandParamType.Boolean },
        ],
    }, (origin, english) => {
        let helpMsg;
        if (english) {
            helpMsg =
                "§e--- YB Block Display Help ---\n" +
                    "§aAuthor: §fTWcreeper876647\n" +
                    "§dAvailable params:\n" +
                    "§bPosition: §fxpos, ypos, zpos\n" +
                    "§bRotation: §fxrot, yrot, zrot\n" +
                    "§bScale: §fscale, xzscale, yscale\n" +
                    "§bBase Position: §fxbasepos, ybasepos, zbasepos\n" +
                    "§bItem: §fitem\n" +
                    "§e---------------------------\n" +
                    "§7* Base params match vanilla FMBE. 'pos' unit is 1/16 block.\n" +
                    "§7* No 'v.' prefix needed, delimiter is ';'.\n" +
                    "§7* Saved to entity properties (permanent), no Molang support.\n" +
                    "§7* Supports {objective,name} scoreboard reading, math functions & nested parentheses.\n" +
                    "§7* Also supports comparison (>, <, ==, !=, >=, <=) and ternary operators (condition ? a : b).\n" +
                    '§f  ex 1: /edit "scale={glass,scale}*0.1"\n' +
                    '§f  ex 2: /edit "ypos=math.abs(-5)*(2+1)"\n' +
                    '§f  ex 3: /edit "item=wool 1 {wool,color}"\n' +
                    '§f  ex 4: /edit "scale={score,a}>10?1:0.5" (if score > 10, scale is 1, else 0.5)\n' +
                    "§9* You can use /setscore <obj> <name> <expr> to calculate and save to scoreboard.\n" +
                    "§c* Type /refresh to fix broken animations (due to distance/relog).\n" +
                    "§7* Position limit is -1000~1000, scale is 0~100, rotation is -360~360 (modify in entities/fox.behavior.json)\n" +
                    "§f* (Lag is expected, it's just for fun lol)\n" +
                    "§e---------------------------";
        }
        else {
            helpMsg =
                "§e--- YB 方塊展示幫助資訊 ---\n" +
                    "§a作者: §fTWcreeper876647\n" +
                    "§d可用參數:\n" +
                    "§b座標位置: §fxpos, ypos, zpos\n" +
                    "§b旋轉角度: §fxrot, yrot, zrot\n" +
                    "§b縮放大小: §fscale, xzscale, yscale\n" +
                    "§b基準位置: §fxbasepos, ybasepos, zbasepos\n" +
                    "§b指定物品: §fitem\n" +
                    "§e---------------------------\n" +
                    "§7* 基本參數與原版 FMBE 一致，座標單位 1:16。\n" +
                    '§7* 不需要 "v." 前綴，多個參數使用 ";" 隔開。\n' +
                    "§7* 數據直接寫在實體屬性且永久保留，缺點是不支援 Molang 語法。\n" +
                    "§7* 支援使用 {計分板,名稱} 來讀取分數，並支援數學函數與多層括號運算。\n" +
                    "§7* 亦支援比較運算子(>, <, ==, !=, >=, <=)與三元運算子(條件?a:b)。\n" +
                    '§f  範例一: /edit "scale={glass,scale}*0.1" (讀取分數並乘以 0.1)\n' +
                    '§f  範例二: /edit "ypos=math.abs(-5)*(2+1)" (純函數與括號)\n' +
                    '§f  範例三: /edit "item=wool 1 {wool,color}" (支援物品副 ID)\n' +
                    '§f  範例四: /edit "scale={score,a}>10?1:0.5" (如果分數>10，縮放為1，否則為0.5)\n' +
                    "§9* 可使用 /setscore <記分板> <名稱> <算式> 指令計算並存回記分板中！\n" +
                    "§c* 若因距離過遠或重進遊戲導致動畫消失，請輸入 /refresh 指令修復。\n" +
                    "§7* 座標限制是-1000~1000，scale是0~100，旋轉是-360~360，可以自己到YB_BlockDisplay/entities/fox.behavior.json 修改\n" +
                    "§f* (效能肯定拉，但是爽啦)\n" +
                    "§e---------------------------";
        }
        const player = origin.sourceEntity;
        player.sendMessage(helpMsg);
        return { status: CustomCommandStatus.Success };
    });
});
