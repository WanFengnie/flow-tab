// 本地与扩展数据持久化层封装
const StorageService = {
  // 检查是否在 Chrome 扩展环境下
  isExtension: typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local,

  async read(keys) {
    if (this.isExtension) {
      return chrome.storage.local.get(keys);
    }
    const result = {};
    for (const key of keys) {
      try {
        const val = localStorage.getItem(key);
        if (val !== null) result[key] = JSON.parse(val);
      } catch (e) {
        console.warn('localStorage parse error:', e);
      }
    }
    return result;
  },

  async set(key, value) {
    try {
      if (this.isExtension) {
        await chrome.storage.local.set({ [key]: value });
      } else {
        localStorage.setItem(key, JSON.stringify(value));
      }
    } catch (e) {
      console.warn('Storage write error:', e);
    }
  },

  // 标签页各自持有的快照可能已经过期，在同源锁内读取并修改最新列表
  async updateList(key, transform) {
    const update = async () => {
      const { [key]: stored } = await this.read([key]);
      const items = transform(Array.isArray(stored) ? stored : []);
      await this.set(key, items);
      return items;
    };
    return navigator.locks ? navigator.locks.request('flow-tab:' + key, update) : update();
  },

  subscribe(onChange) {
    if (this.isExtension) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        onChange(Object.fromEntries(Object.entries(changes).map(([k, change]) => [k, change.newValue])));
      });
      return;
    }
    window.addEventListener('storage', event => {
      if (!event.key || event.storageArea !== localStorage) return;
      try {
        onChange({ [event.key]: event.newValue === null ? undefined : JSON.parse(event.newValue) });
      } catch (e) {
        console.warn('Storage change error:', e);
      }
    });
  }
};

window.StorageService = StorageService;
