"use strict";

const fs = require("fs");
const path = require("path");

const APP_HTML_PATH = path.join(__dirname, "..", "..", "index.html");

// index.html tek büyük bir <script> içinde tüm uygulama mantığını barındırıyor
// (ayrı modüller yok). Bu yüzden fonksiyonları gerçek kaynaktan, satır satır
// kopyalamadan, ismiyle çıkarıp izole bir sandbox'ta çalıştırıyoruz. Böylece
// testler her zaman index.html'deki GÜNCEL koda karşı çalışır.
function extractFunctionSource(src, name) {
    const marker = `function ${name}(`;
    const startIdx = src.indexOf(marker);
    if (startIdx === -1) {
        throw new Error(`Fonksiyon index.html içinde bulunamadı: ${name}`);
    }

    const parenIdx = src.indexOf("(", startIdx);
    let depthP = 0;
    let j = parenIdx;
    for (; j < src.length; j++) {
        if (src[j] === "(") depthP++;
        else if (src[j] === ")") {
            depthP--;
            if (depthP === 0) { j++; break; }
        }
    }

    let i = src.indexOf("{", j);
    let depth = 0;
    for (; i < src.length; i++) {
        if (src[i] === "{") depth++;
        else if (src[i] === "}") {
            depth--;
            if (depth === 0) { i++; break; }
        }
    }

    return src.slice(startIdx, i);
}

let cachedHtml = null;
function readAppHtml() {
    if (!cachedHtml) {
        cachedHtml = fs.readFileSync(APP_HTML_PATH, "utf8");
    }
    return cachedHtml;
}

/**
 * index.html'den fonksiyonları ismiyle çıkarır ve verilen mock'larla
 * (Date, diameters, stocks, vb.) izole bir sandbox'ta çalıştırılabilir hale getirir.
 * mock'ta olmayan her isim (Math, Number, ...) normal global scope'tan gelir.
 */
function loadAppFunctions(names, mocks = {}) {
    const html = readAppHtml();
    const source = names.map(name => extractFunctionSource(html, name)).join("\n\n");
    const mockNames = Object.keys(mocks);
    const body = `${source}\nreturn { ${names.join(", ")} };`;
    const factory = new Function(...mockNames, body);
    return factory(...mockNames.map(name => mocks[name]));
}

function makeFixedDate(isoString) {
    const fixedMs = new Date(isoString).getTime();
    return class FixedDate extends Date {
        constructor(...args) {
            if (args.length === 0) {
                super(fixedMs);
            } else {
                super(...args);
            }
        }
        static now() {
            return fixedMs;
        }
    };
}

module.exports = { extractFunctionSource, loadAppFunctions, makeFixedDate };
