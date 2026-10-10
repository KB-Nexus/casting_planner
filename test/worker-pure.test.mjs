import test from "node:test";
import assert from "node:assert/strict";
import { isValidPlan, secureEqual, escapeHtml } from "../cloud/src/worker.js";

test("isValidPlan: gecerli bir plani kabul eder", () => {
    const plan = {
        headers: ["Tarih", "Musteri"],
        rows: [{ cells: ["01.01.2026", "ABC"] }],
    };
    assert.equal(isValidPlan(plan), true);
});

test("isValidPlan: hucre sayisi baslik sayisiyla eslesmezse reddeder", () => {
    const plan = {
        headers: ["Tarih", "Musteri"],
        rows: [{ cells: ["01.01.2026"] }],
    };
    assert.equal(isValidPlan(plan), false);
});

test("isValidPlan: bos baslik dizisini reddeder", () => {
    assert.equal(isValidPlan({ headers: [], rows: [] }), false);
});

test("isValidPlan: 20'den fazla baslik reddeder", () => {
    const headers = Array.from({ length: 21 }, (_, i) => `H${i}`);
    assert.equal(isValidPlan({ headers, rows: [] }), false);
});

test("isValidPlan: null/undefined girdiyi reddeder", () => {
    assert.equal(isValidPlan(null), false);
    assert.equal(isValidPlan(undefined), false);
});

test("secureEqual: ayni degerler icin true doner", async () => {
    assert.equal(await secureEqual("gizli-sifre", "gizli-sifre"), true);
});

test("secureEqual: farkli degerler icin false doner", async () => {
    assert.equal(await secureEqual("gizli-sifre", "yanlis-sifre"), false);
});

test("escapeHtml: HTML ozel karakterlerini kacislar", () => {
    assert.equal(escapeHtml(`<script>alert("x")</script>`), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
});

test("escapeHtml: null/undefined icin bos string davranisi", () => {
    assert.equal(escapeHtml(null), "null");
    assert.equal(escapeHtml(undefined), "undefined");
});

test("resolveSessionPurpose: yalnizca konsol ve mobil oturum turlerini kabul eder", async () => {
    const { resolveSessionPurpose } = await import("../cloud/src/worker.js");
    assert.equal(resolveSessionPurpose("console"), "console");
    assert.equal(resolveSessionPurpose("mobile"), "mobile");
    // Bilinmeyen/eksik deger masaustu oturumu sayilir; tek-yazar kurali uygulanir.
    assert.equal(resolveSessionPurpose("hack"), null);
    assert.equal(resolveSessionPurpose(undefined), null);
});

test("planTableFor: fason plani ayri tabloya, digerleri Kenan tablosuna gider", async () => {
    const { planTableFor } = await import("../cloud/src/worker.js");
    assert.equal(planTableFor("fason"), "fason_plan");
    assert.equal(planTableFor("plan-list"), "current_plan");
    assert.equal(planTableFor(undefined), "current_plan");
    assert.equal(planTableFor("current_plan; DROP TABLE users"), "current_plan");
});

test("extractStockSettings: yalnizca stok alanlarini sayi olarak dondurur", async () => {
    const { extractStockSettings } = await import("../cloud/src/worker.js");
    const result = extractStockSettings({
        stock127_1: "100000", stock127_2: "0", stock127_3: "",
        usage127: "13", usage254: "36,5x",
        stockBaseTime: "08:00",
        baseLotNumber: "6982", sessionSecret: "gizli"
    });
    assert.deepEqual(result.stock["127"], [100000, 0, null]);
    assert.deepEqual(result.stock["178"], [null, null, null]);
    assert.equal(result.usage["127"], 13);
    assert.equal(result.usage["254"], 36, "parseFloat bastaki sayiyi alir");
    assert.equal(result.stockBaseTime, "08:00");
    assert.equal("baseLotNumber" in result, false);
    assert.equal(JSON.stringify(result).includes("gizli"), false);
    assert.equal(extractStockSettings({ stockBaseTime: "<script>" }).stockBaseTime, null);
    assert.deepEqual(extractStockSettings(null).stock["203"], [null, null, null]);
});
