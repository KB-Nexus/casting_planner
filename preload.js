const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('networkStore', {
    getAppVersion: () => ipcRenderer.invoke('app-version'),
    load: () => ipcRenderer.invoke('network-load'),
    save: (data) => ipcRenderer.invoke('network-save', data),
    getStatus: () => ipcRenderer.invoke('network-status'),
    listBackups: () => ipcRenderer.invoke('network-list-backups'),
    loadBackup: (filename) => ipcRenderer.invoke('network-load-backup', filename),
    uploadCloudPlan: (plan) => ipcRenderer.invoke('cloud-plan-upload', plan),
    uploadCloudHistory: (records) => ipcRenderer.invoke('cloud-history-upload', records),
    logAudit: (action, detail) => ipcRenderer.invoke('cloud-audit-log', action, detail),
    listAuditLog: (limit) => ipcRenderer.invoke('cloud-audit-list', limit),
    openReportWindow: (html) => ipcRenderer.invoke('open-report-window', html),
    printCurrentWindow: () => ipcRenderer.invoke('print-current-window'),
    openCustomerWindow: () => ipcRenderer.invoke('open-customer-window'),
    notifyCustomerWindowReady: () => ipcRenderer.send('customer-window-ready'),
    notifyMainWindowReady: () => ipcRenderer.send('main-window-ready'),
});

contextBridge.exposeInMainWorld('whatsappStore', {
    openLatestPdf: () => ipcRenderer.invoke('whatsapp-open-latest-pdf'),
    openLatestStockPdf: () => ipcRenderer.invoke('whatsapp-open-latest-stock-pdf'),
    onQr: (callback) => ipcRenderer.on('whatsapp-qr', (event, dataUrl) => callback(dataUrl)),
    onStatus: (callback) => ipcRenderer.on('whatsapp-status', (event, status) => callback(status)),
});

contextBridge.exposeInMainWorld('authStore', {
    getSession: () => ipcRenderer.invoke('auth-get-session'),
    getRemembered: () => ipcRenderer.invoke('auth-get-remembered'),
    login: (username, password, remember) => ipcRenderer.invoke('auth-login', username, password, remember),
    logout: () => ipcRenderer.invoke('auth-logout'),
    listUsers: () => ipcRenderer.invoke('auth-list-users'),
    createUser: (username, password, role) => ipcRenderer.invoke('auth-create-user', { username, password, role }),
    deleteUser: (username) => ipcRenderer.invoke('auth-delete-user', username),
    onForcedLogout: (callback) => ipcRenderer.on('auth-forced-logout', (event, reasonText) => callback(reasonText)),
});
