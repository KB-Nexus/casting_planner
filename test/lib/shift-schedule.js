"use strict";

const { loadAppFunctions } = require("./extract-app-functions");

const SHIFT_DIAMETERS = ["127", "178", "203", "254"];
const BASE_MOCKS = {
    SHIFT_MODES: ["double", "single", "off"],
    SHIFT_DIAMETERS,
    SHIFT_DAY_START: "08:00",
    SHIFT_DAY_END: "20:00"
};

const SHIFT_FUNCTION_NAMES = [
    "parseShiftMinutes",
    "normalizeShiftDiameterSchedule",
    "normalizeShiftSchedule",
    "getShiftDiameterSchedule",
    "getShiftDateKey",
    "getShiftModeForDate",
    "isShiftScheduleFullTime",
    "forEachShiftWorkSegment",
    "getShiftWorkingHoursBetween",
    "getShiftConsumption",
    "getStockEmptyInfo"
];

function loadShiftNormalizer() {
    return loadAppFunctions(["parseShiftMinutes", "normalizeShiftDiameterSchedule", "normalizeShiftSchedule"], BASE_MOCKS)
        .normalizeShiftSchedule;
}

// index.html'deki gerçek vardiya fonksiyonlarını verilen takvimle yükler.
// Takvim verilmezse varsayılan (her çap her gün çift vardiya) kullanılır.
function loadShiftFunctions(schedule = null) {
    return loadAppFunctions(SHIFT_FUNCTION_NAMES, {
        ...BASE_MOCKS,
        SHIFT_SCHEDULE_MAX_DAYS: 3660,
        shiftSchedule: loadShiftNormalizer()(schedule)
    });
}

module.exports = { loadShiftFunctions, loadShiftNormalizer };
