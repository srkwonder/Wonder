// www/vpn.js — VPN detection module
(function() {
  if (!window.Capacitor || !window.Capacitor.isNativePlatform()) { console.log('[WONDER] VPN: web'); return; }
  const VpnBridge = window.Capacitor?.Plugins?.VpnBridge;
  const VpnModule = {
    _polling: false,
    async isActive() {
      if (!VpnBridge) return { active: false, unknown: true };
      try { return await VpnBridge.isVpnActive(); }
      catch(e) { return { active: false, unknown: true, error: e.message }; }
    },
    async openSettings() { if (!VpnBridge) return false; try { await VpnBridge.openVpnSettings(); return true; } catch(e) { return false; } },
    async launchApp(pkg) { if (!VpnBridge) return false; try { await VpnBridge.launchVpnApp({ package: pkg }); return true; } catch(e) { return false; } },
    async listApps() { if (!VpnBridge) return []; try { const r = await VpnBridge.listVpnApps(); return r.apps || []; } catch(e) { return []; } },
    startPolling(cb, intervalMs = 5000
