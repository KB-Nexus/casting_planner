"use strict";

// Kayıtlı liste, Geçmiş Dökümler'in tam kopyası yerine yalnızca kimlikleri
// saklar; yükleme yine kayıt anındaki geçmişe döner.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions } = require("./lib/extract-app-functions");

const rec = (id, lot, completedAt) => ({ id, lot: String(lot), customer: "C" + lot, completedAt });
const A = rec("a", 7001, "2026-11-01T08:00:00Z");
const B = rec("b", 7002, "2026-11-02T08:00:00Z");
const C = rec("c", 7003, "2026-11-03T08:00:00Z");
const D = rec("d", 7004, "2026-11-04T08:00:00Z");

function load(history) {
    return loadAppFunctions(["compactSavedPlanList", "resolveSavedListHistory"], { completedCastings: history });
}

test("eski biçim kimlik biçimine çevrilir; geçmişte olmayan kayıt korunur", () => {
    const { compactSavedPlanList } = load([]);
    const old = { savedAt: "x", slotPlan: [1], completedCastings: [B, A] };
    const compact = compactSavedPlanList(old, [C, B]);
    assert.equal(compact.completedCastings, undefined);
    assert.deepEqual(compact.completedCastingIds, ["b", "a"]);
    assert.deepEqual(compact.completedCastingsExtra, [A]);
    assert.deepEqual(compact.slotPlan, [1]);
    assert.ok(old.completedCastings, "girdi değiştirilmez");
});

test("kimlik biçimi zaten küçükse aynı nesne döner", () => {
    const { compactSavedPlanList } = load([]);
    const snapshot = { completedCastingIds: ["a"] };
    assert.equal(compactSavedPlanList(snapshot, [A]), snapshot);
    assert.equal(compactSavedPlanList(null, [A]), null);
});

test("yükleme sonradan eklenen dökümleri çıkarır", () => {
    const { resolveSavedListHistory } = load([D, C, B, A]);
    const result = resolveSavedListHistory({ completedCastingIds: ["b", "a"] });
    assert.deepEqual(result.records.map(r => r.id), ["b", "a"]);
    assert.deepEqual(result.dropped.map(r => r.id), ["d", "c"]);
    assert.deepEqual(result.restored, []);
});

test("çevrilmiş eski listede, sonradan silinen kayıt yine geri gelir", () => {
    const { resolveSavedListHistory } = load([C, B]);
    const result = resolveSavedListHistory({ completedCastingIds: ["b", "a"], completedCastingsExtra: [A] });
    assert.deepEqual(result.records.map(r => r.id), ["b", "a"]);
    assert.deepEqual(result.dropped.map(r => r.id), ["c"]);
    assert.deepEqual(result.restored.map(r => r.id), ["a"]);
});

test("eski biçimli liste eskisi gibi davranır", () => {
    const { resolveSavedListHistory } = load([C, B]);
    const result = resolveSavedListHistory({ completedCastings: [B, A] });
    assert.deepEqual(result.records.map(r => r.id), ["b", "a"]);
    assert.deepEqual(result.dropped.map(r => r.id), ["c"]);
    assert.deepEqual(result.restored.map(r => r.id), ["a"]);
});

test("geçmiş bilgisi olmayan listede geçmişe dokunulmaz", () => {
    const { resolveSavedListHistory } = load([A]);
    assert.equal(resolveSavedListHistory({ slotPlan: [] }), null);
    assert.equal(resolveSavedListHistory(null), null);
});

test("çevir + çöz, eski biçimle aynı sonucu verir (gerçek boyutta)", () => {
    const history = Array.from({ length: 850 }, (_, i) => rec("id" + i, 7000 + i, new Date(Date.UTC(2026, 5, 1) + i * 3600000).toISOString())).reverse();
    const savedAt = history.slice(20);           // liste kaydedildiğinde 830 kayıt vardı
    const now = history.filter((r, i) => i !== 100); // sonra 20 döküm eklendi, bir kayıt silindi
    const { compactSavedPlanList, resolveSavedListHistory } = load(now);
    const compact = compactSavedPlanList({ completedCastings: savedAt }, now);
    const viaIds = resolveSavedListHistory(compact);
    const viaOld = resolveSavedListHistory({ completedCastings: savedAt });
    assert.deepEqual(viaIds.records.map(r => r.id), viaOld.records.map(r => r.id));
    assert.deepEqual(viaIds.dropped.map(r => r.id), viaOld.dropped.map(r => r.id));
    assert.deepEqual(viaIds.restored.map(r => r.id), viaOld.restored.map(r => r.id));
    assert.ok(JSON.stringify(compact).length < JSON.stringify(savedAt).length / 5);
});
