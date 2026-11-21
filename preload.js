const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('networkStore', {
    getAppVersion: () => ipcRenderer.invoke('app-version'),
    load: () => ipcRenderer.invoke('network-load'),
    save: (data) => ipcRenderer.invoke('network-save', data),
    uploadCloudPlan: (plan) => ipcRenderer.invoke('cloud-plan-upload', plan),
    uploadCloudHistory: (records) => ipcRenderer.invoke('cloud-history-upload', records),
    logAudit: (action, detail) => ipcRenderer.invoke('cloud-audit-log', action, detail),
    listAuditLog: (limit) => ipcRenderer.invoke('cloud-audit-list', limit),
    openReportWindow: (html) => ipcRenderer.invoke('open-report-window', html),
    focusPopupWindow: (name) => ipcRenderer.invoke('focus-popup-window', name),
    printCurrentWindow: () => ipcRenderer.invoke('print-current-window'),
    writeClipboardImage: (dataUrl) => ipcRenderer.invoke('clipboard-write-image', dataUrl),
    openCustomerWindow: () => ipcRenderer.invoke('open-customer-window'),
    notifyCustomerWindowReady: () => ipcRenderer.send('customer-window-ready'),
    notifyMainWindowReady: () => ipcRenderer.send('main-window-ready'),
    openMiniPanel: () => ipcRenderer.invoke('open-mini-panel'),
    pushMiniPanelSnapshot: (snapshot) => ipcRenderer.send('mini-panel-snapshot', snapshot),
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
