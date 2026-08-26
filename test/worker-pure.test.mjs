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
