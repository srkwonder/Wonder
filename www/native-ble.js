// www/native-ble.js — v12.1 (requestLEScan corrigido + permissões)
(function() {
  if (!window.Capacitor || !window.Capacitor.isNativePlatform || !window.Capacitor.isNativePlatform()) {
    console.log('[WONDER] Web mode');
    return;
  }
  const BleClient = window.Capacitor?.Plugins?.BluetoothLe;
  if (!BleClient) {
    console.error('[WONDER] BleClient missing');
    window.WonderBridgeError = 'Plugin BluetoothLe não encontrado no APK';
    return;
  }

  function toDataView(data) {
    if (!data) return new DataView(new ArrayBuffer(0));
    if (data instanceof DataView) return data;
    if (data instanceof ArrayBuffer) return new DataView(data);
    if (ArrayBuffer.isView(data)) return new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (Array.isArray(data)) return new DataView(new Uint8Array(data).buffer);
    return new DataView(new ArrayBuffer(0));
  }
  function fromDataView(dv) {
    if (!dv) return new Uint8Array(0);
    return new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
  }

  class NativeChar {
    constructor(deviceId, serviceUUID, charUUID, properties) {
      this.deviceId = deviceId;
      this.serviceUUID = serviceUUID;
      this.uuid = charUUID.toLowerCase();
      this.properties = properties || {};
      this._listeners = {};
    }
    async readValue() { return await BleClient.read(this.deviceId, this.serviceUUID, this.uuid); }
    async writeValue(data) { await BleClient.write(this.deviceId, this.serviceUUID, this.uuid, toDataView(data)); }
    async startNotifications() {
      await BleClient.startNotifications(this.deviceId, this.serviceUUID, this.uuid, (dv) => {
        const evt = { target: { value: dv } };
        (this._listeners['characteristicvaluechanged'] || []).forEach(cb => cb(evt));
      });
      return this;
    }
    async stopNotifications() { await BleClient.stopNotifications(this.deviceId, this.serviceUUID, this.uuid); }
    addEventListener(t, cb) { if (!this._listeners[t]) this._listeners[t] = []; this._listeners[t].push(cb); }
    removeEventListener(t, cb) {
      if (!this._listeners[t]) return;
      this._listeners[t] = this._listeners[t].filter(x => x !== cb);
    }
    async getDescriptors() { return []; }
  }

  class NativeService {
    constructor(deviceId, uuid) { this.deviceId = deviceId; this.uuid = uuid.toLowerCase(); }
    async getCharacteristics() {
      const chars = await BleClient.getCharacteristics(this.deviceId, this.uuid);
      return chars.map(c => new NativeChar(this.deviceId, this.uuid, c.uuid, c.properties));
    }
  }

  class NativeGatt {
    constructor(deviceId, device) { this.deviceId = deviceId; this.device = device; this.connected = false; }
    async connect() {
      await BleClient.connect(this.deviceId, () => {
        this.connected = false;
        if (this.device._onDisconnect) this.device._onDisconnect();
      });
      this.connected = true;
      return this;
    }
    async disconnect() { await BleClient.disconnect(this.deviceId); this.connected = false; }
    async getPrimaryServices() {
      const svcs = await BleClient.getServices(this.deviceId);
      return svcs.map(s => new NativeService(this.deviceId, s.uuid));
    }
  }

  class NativeDevice {
    constructor(info) {
      this.id = info.deviceId;
      this.name = info.name || info.localName || null;
      let md = null;
      if (info.manufacturerData instanceof Map && info.manufacturerData.size > 0) {
        const entry = info.manufacturerData.entries().next().value;
        const cidStr = entry[0];
        const dataDv = entry[1];
        let cidNum = 0;
        if (typeof cidStr === 'string') {
          cidNum = cidStr.toLowerCase().startsWith('0x') ? parseInt(cidStr, 16) : parseInt(cidStr, 10);
        } else if (typeof cidStr === 'number') {
          cidNum = cidStr;
        }
        const raw = fromDataView(dataDv);
        const buf = new Uint8Array(2 + raw.length);
        new DataView(buf.buffer).setUint16(0, cidNum, true);
        buf.set(raw, 2);
        md = buf.buffer;
      }
      let sd = new Map();
      if (info.serviceData instanceof Map) {
        for (const [k, v] of info.serviceData.entries()) sd.set(String(k).toLowerCase(), v);
      }
      this.advertisementData = {
        manufacturerData: md,
        serviceData: sd,
        serviceUuids: (info.uuids || []).map(u => u.toLowerCase()),
        txPower: info.txPower,
        rssi: info.rssi,
      };
      this._gatt = new NativeGatt(this.id, this);
    }
    get gatt() { return this._gatt; }
    addEventListener(type, cb) { if (type === 'gattserverdisconnected') this._onDisconnect = cb; }
  }

  const WonderBridge = {
    isNative: true,
    _initialized: false,
    _discovered: new Map(),

    async _ensureInit() {
      if (this._initialized) return;
      await BleClient.initialize({ androidNeverForLocation: true });
      if (typeof BleClient.requestPermissions === 'function') {
        try { await BleClient.requestPermissions(); } catch (e) { console.warn('requestPermissions:', e); }
      }
      this._initialized = true;
    },

    async passiveScan(ms = 8000, onProgress = null) {
      await this._ensureInit();
      this._discovered.clear();
      const callback = (result) => {
        if (!result || !result.device) return;
        const id = result.device.deviceId;
        if (!id) return;
        if (!this._discovered.has(id)) {
          const info = {
            deviceId: id,
            name: result.localName || result.device.name || null,
            rssi: result.rssi,
            txPower: result.txPower,
            uuids: result.uuids || [],
            manufacturerData: result.manufacturerData,
            serviceData: result.serviceData,
          };
          this._discovered.set(id, info);
          if (onProgress) onProgress(info);
        }
      };
      // CORREÇÃO: requestLEScan em vez de startLEScan
      await BleClient.requestLEScan({ allowDuplicates: false }, callback);
      await new Promise(r => setTimeout(r, ms));
      try { await BleClient.stopLEScan(); } catch (e) {}
      return Array.from(this._discovered.values());
    },

    wrapDevice(info) { return new NativeDevice(info); },
  };

  window.WonderBridge = WonderBridge;
  console.log('[WONDER] WonderBridge ready (requestLEScan)');
})();
