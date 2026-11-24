"use strict";

// Slot'a sağ tık → "Ekle" sonrası eklenen boş satırın altındaki KM dökümünün
// kopyası olması (2026-11-24, Lot 7215). İki kök neden:
// 1) KM satırlarını okumak (loadManualKmSlots) okunan listeyi depoya geri
//    yazıyordu; gizli Müşteriler penceresi, ana pencere siparişleri yazıp KM
//    satırlarını henüz yazmamışken eski KM listesini geri yazıyordu.
// 2) Tek bir işlemin art arda kayıtları ayrı geri alma adımlarıydı; tek
//    Ctrl+Z siparişleri geri kaydırıp KM satırlarını kaymış bırakıyordu.

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions } = require("./lib/extract-app-functions.js");

function makeStorage(initial = {}) {
    const data = { ...initial };
    const writes = [];
    return {
        writes,
        getItem: key => (key in data ? data[key] : null),
        setItem: (key, value) => { writes.push(key); data[key] = String(value); },
        removeItem: key => { delete data[key]; },
    };
}

function makeDocument(customerWindow) {
    return { body: { classList: { contains: name => customerWindow && name === "customer-window-mode" } } };
}

const KEY = "castingPlannerManualKmSlots";
const STORED = JSON.stringify([{ slotKey: "slot:4", slotNumber: 4, source: "user", diameter: "203" }]);

function loadKm(storage, customerWindow) {
    return loadAppFunctions(["loadManualKmSlots"], {
        localStorage: storage,
        document: makeDocument(customerWindow),
        MANUAL_SLOT_STORAGE_KEY: KEY,
        diameters: { "127": 1, "178": 1, "203": 1, "254": 1 },
        manualKmSlots: [],
        console,
    });
}

test("KM satırlarını okumak, liste zaten düzgünse depoya yazmaz", () => {
    const storage = makeStorage({ [KEY]: STORED });
    loadKm(storage, false).loadManualKmSlots();
    assert.deepEqual(storage.writes, []);
});

test("Müşteriler penceresi KM satırlarını okurken depoya hiç yazmaz (bozuk kayıt olsa bile)", () => {
    const broken = JSON.stringify([{ slotKey: "slot:4", slotNumber: 4, diameter: "203" }, { slotNumber: "x", diameter: "999" }]);
    const storage = makeStorage({ [KEY]: broken });
    loadKm(storage, true).loadManualKmSlots();
    assert.deepEqual(storage.writes, []);
});

test("Ana pencere bozuk KM kaydını temizleyip yazar", () => {
    const broken = JSON.stringify([{ slotKey: "slot:4", slotNumber: 4, diameter: "203" }, { slotNumber: "x", diameter: "999" }]);
    const storage = makeStorage({ [KEY]: broken });
    loadKm(storage, false).loadManualKmSlots();
    assert.deepEqual(storage.writes, [KEY]);
    assert.equal(JSON.parse(storage.getItem(KEY)).length, 1);
});

test("Tek işlemin art arda kayıtları tek geri alma adımıdır; sonraki işlem ayrı adımdır", async () => {
    let state = { orders: "A", km: "A" };
    const undoHistory = [];
    const { recordUndoCheckpoint } = loadAppFunctions(["recordUndoCheckpoint"], {
        isRestoringUndo: false,
        isUndoRecordingSuppressed: false,
        undoCheckpointBatchOpen: false,
        lastUndoSnapshot: JSON.stringify(state),
        undoHistory,
        redoHistory: [],
        serializeUndoState: () => JSON.stringify(state),
        saveUndoHistory: () => {},
        queueMicrotask,
    });

    // "Ekle": önce siparişler, sonra KM satırları kaydedilir.
    state = { ...state, orders: "B" }; recordUndoCheckpoint();
    state = { ...state, km: "B" }; recordUndoCheckpoint();
    assert.equal(undoHistory.length, 1);
    assert.deepEqual(JSON.parse(undoHistory[0]), { orders: "A", km: "A" }, "geri al ara duruma değil, işlem öncesine döner");

    await Promise.resolve();
    state = { ...state, orders: "C" }; recordUndoCheckpoint();
    assert.equal(undoHistory.length, 2);
    assert.deepEqual(JSON.parse(undoHistory[1]), { orders: "B", km: "B" });
});
