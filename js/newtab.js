// Flow Tab 主逻辑控制器
document.addEventListener('DOMContentLoaded', async () => {
  // 1. 初始化主题与偏好设置
  const settings = await StorageService.read([
    'theme_accent', 'theme_mode', 'default_engine', 'custom_engines', 'custom_shortcuts',
    'custom_engine_url', 'custom_engine_name', 'search_history', 'enable_search_suggestions',
    'enable_online_suggestions', 'enable_search_history', 'shortcut_mode'
  ]).catch(error => {
    console.warn('Storage read error:', error);
    return { enable_search_suggestions: false };
  });
  ThemeManager.init(settings);

  function moveItem(items, sourceId, targetId) {
    const from = items.findIndex(item => item.id === sourceId);
    const to = items.findIndex(item => item.id === targetId);
    if (from !== -1 && to !== -1) {
      const [moved] = items.splice(from, 1);
      items.splice(to, 0, moved);
    }
    return items;
  }

  function saveItem(key, item, editing) {
    return StorageService.updateList(key, items => editing
      ? items.map(existing => existing.id === item.id ? item : existing)
      : [...items, item]);
  }

  function isComposing(event) {
    return event.isComposing || event.keyCode === 229;
  }

  // 2. DOM 元素缓存
  const mainInput = document.getElementById('mainInput');
  const sendBtn = document.getElementById('sendActionBtn');
  const slashPalette = document.getElementById('slashPalette');
  const paletteList = document.getElementById('paletteList');
  const engineSelectorChip = document.getElementById('engineSelectorChip');
  const engineChipName = document.getElementById('engineChipName');
  const engineMenu = document.getElementById('engineMenu');
  const bentoBtn = document.getElementById('bentoBtn');
  const bentoMenu = document.getElementById('bentoMenu');
  const bentoGrid = document.getElementById('bentoGrid');
  const bentoAddToggleBtn = document.getElementById('bentoAddToggleBtn');
  const bentoAddForm = document.getElementById('bentoAddForm');
  const shortcutNameInput = document.getElementById('shortcutNameInput');
  const shortcutUrlInput = document.getElementById('shortcutUrlInput');
  const shortcutIconInput = document.getElementById('shortcutIconInput');
  const bentoFormTitle = document.getElementById('bentoFormTitle');
  const bentoSaveBtn = document.getElementById('bentoSaveBtn');
  const bentoCancelBtn = document.getElementById('bentoCancelBtn');
  let editingShortcutId = null;

  // 自定义搜索引擎 DOM 缓存与状态
  const customEnginesList = document.getElementById('customEnginesList');
  const customEngineAddBtn = document.getElementById('customEngineAddBtn');
  const customEngineForm = document.getElementById('customEngineForm');
  const customEngineFormTitle = document.getElementById('customEngineFormTitle');
  const customEngineNameInput = document.getElementById('customEngineNameInput');
  const customEngineUrlInput = document.getElementById('customEngineUrlInput');
  const customEngineSaveBtn = document.getElementById('customEngineSaveBtn');
  const customEngineCancelBtn = document.getElementById('customEngineCancelBtn');

  let editingEngineId = null;

  // 自定义搜索引擎列表持久化数据与平滑迁移
  let customEngines = Array.isArray(settings.custom_engines) ? settings.custom_engines : [];
  if (settings.custom_engines === undefined && settings.custom_engine_url) {
    customEngines = await StorageService.updateList('custom_engines', items => items.length ? items : [{
      id: 'custom', name: settings.custom_engine_name || '自定义', url: settings.custom_engine_url
    }]);
  }

  // 辅助函数：根据模板动态拼接自定义搜索地址
  function formatCustomSearchUrl(template, query) {
    const q = encodeURIComponent(query.trim());
    const t = (template || '').trim();
    if (!t) {
      return `https://duckduckgo.com/?q=${q}`;
    }
    if (t.includes('%s')) {
      return t.replace(/%s/g, q);
    }
    if (t.includes('{q}')) {
      return t.replace(/\{q\}/g, q);
    }
    if (t.endsWith('=') || t.endsWith('?') || t.endsWith('/')) {
      return t + q;
    }
    return t.includes('?') ? `${t}&q=${q}` : `${t}?q=${q}`;
  }

  // 主题设置相关
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const themeSettings = document.getElementById('themeSettings');
  const darkModeSwitch = document.getElementById('darkModeSwitch');

  let selectedPaletteIndex = 0;
  let filteredCommands = [...COMMANDS];
  let currentActiveEngine = ThemeManager.defaultEngine || 'google';

  // 3. 基础预设引擎元数据
  const ENGINES = {
    google: { name: 'Google', url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
    baidu: { name: '百度', url: (q) => `https://www.baidu.com/s?wd=${encodeURIComponent(q)}` },
    bing: { name: '必应', url: (q) => `https://cn.bing.com/search?q=${encodeURIComponent(q)}` },
    github: { name: 'GitHub', url: (q) => `https://github.com/search?q=${encodeURIComponent(q)}` }
  };

  function getActiveEngineExecutor() {
    if (ENGINES[currentActiveEngine]) {
      return ENGINES[currentActiveEngine];
    }
    const customItem = customEngines.find(c => c.id === currentActiveEngine);
    if (customItem) {
      return {
        name: customItem.name,
        url: (q) => formatCustomSearchUrl(customItem.url, q)
      };
    }
    return ENGINES.google;
  }

  function updateEngineDisplay(engineKey) {
    const previous = currentActiveEngine;
    currentActiveEngine = engineKey;
    const customItem = customEngines.find(c => c.id === engineKey);
    if (customItem) {
      engineChipName.textContent = customItem.name;
    } else if (ENGINES[engineKey]) {
      engineChipName.textContent = ENGINES[engineKey].name;
    } else {
      engineChipName.textContent = 'Google';
      currentActiveEngine = 'google';
    }

    if (previous !== currentActiveEngine && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      engineChipName.getAnimations().forEach(animation => animation.cancel());
      engineChipName.animate([
        { opacity: 0.4, transform: 'translateY(3px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 150, easing: 'ease-out' });
    }

    // 同步基础 4 选项激活态
    document.querySelectorAll('#engineMenu .engine-option:not(.custom-engine-item)').forEach(opt => {
      if (opt.getAttribute('data-engine') === currentActiveEngine) {
        opt.classList.add('active');
      } else {
        opt.classList.remove('active');
      }
    });

    // 同步自定义选项激活态
    document.querySelectorAll('.custom-engine-item').forEach(opt => {
      if (opt.getAttribute('data-engine') === currentActiveEngine) {
        opt.classList.add('active');
      } else {
        opt.classList.remove('active');
      }
    });
  }

  function renderCustomEngines() {
    if (!customEnginesList) return;
    customEnginesList.innerHTML = '';
    if (customEngines.length === 0) {
      customEnginesList.innerHTML = `<div class="custom-engines-empty">暂无自定义，点击上方“+ 添加”</div>`;
      return;
    }

    let draggedEngineId = null;

    customEngines.forEach(item => {
      const div = document.createElement('div');
      div.className = `engine-option custom-engine-item ${item.id === currentActiveEngine ? 'active' : ''}`;
      div.setAttribute('data-engine', item.id);
      div.setAttribute('draggable', 'true');

      div.innerHTML = `
        <div class="engine-option-left">
          <span class="engine-option-icon">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <line x1="2" y1="12" x2="22" y2="12"/>
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
            </svg>
          </span>
          <span class="custom-engine-name-text"></span>
        </div>
        <div class="custom-engine-actions-right">
          <button type="button" class="custom-engine-edit-btn" title="编辑" aria-label="编辑">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
              <path d="m15 5 4 4"/>
            </svg>
          </button>
          <button type="button" class="custom-engine-del-btn" title="删除" aria-label="删除">✕</button>
        </div>
      `;
      const nameEl = div.querySelector('.custom-engine-name-text');
      nameEl.textContent = item.name;
      nameEl.title = item.name;

      div.addEventListener('click', () => {
        selectEngine(item.id);
      });

      // 拖拽排序事件监听
      div.addEventListener('dragstart', (e) => {
        if (e.target.closest('.custom-engine-edit-btn') || e.target.closest('.custom-engine-del-btn')) {
          e.preventDefault();
          return;
        }
        draggedEngineId = item.id;
        div.classList.add('is-dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
      });

      div.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (draggedEngineId && draggedEngineId !== item.id) {
          div.classList.add('drag-over');
        }
      });

      div.addEventListener('dragleave', () => {
        div.classList.remove('drag-over');
      });

      div.addEventListener('drop', async (e) => {
        e.preventDefault();
        div.classList.remove('drag-over');
        if (!draggedEngineId || draggedEngineId === item.id) return;

        const sourceId = draggedEngineId;
        customEngines = await StorageService.updateList('custom_engines',
          items => moveItem(items, sourceId, item.id));
        renderCustomEngines();
      });

      div.addEventListener('dragend', () => {
        draggedEngineId = null;
        document.querySelectorAll('.custom-engine-item').forEach(el => {
          el.classList.remove('is-dragging', 'drag-over');
        });
      });

      const editBtn = div.querySelector('.custom-engine-edit-btn');
      if (editBtn) {
        editBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          showCustomEngineForm(item);
        });
      }

      const delBtn = div.querySelector('.custom-engine-del-btn');
      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteCustomEngine(item.id);
        });
      }

      customEnginesList.appendChild(div);
    });
  }

  renderCustomEngines();
  updateEngineDisplay(currentActiveEngine);

  // --- 搜索联想与历史记录管理 ---
  const searchSuggestionsPopover = document.getElementById('searchSuggestionsPopover');
  const suggestionsList = document.getElementById('suggestionsList');
  const suggestionsHeaderTitle = document.getElementById('suggestionsHeaderTitle');
  const searchSuggestionsSwitch = document.getElementById('searchSuggestionsSwitch');

  const searchHistorySwitch = document.getElementById('searchHistorySwitch');
  // 旧开关只用于初始化两项偏好，之后单独保存，避免升级后重新开启联网
  const legacyEnabled = settings.enable_search_suggestions !== false;
  let enableSearchSuggestions = settings.enable_online_suggestions ?? legacyEnabled;
  let enableSearchHistory = settings.enable_search_history ?? legacyEnabled;
  let searchHistory = Array.isArray(settings.search_history) ? settings.search_history : [];
  let currentSuggestions = [];
  let selectedSuggestionIndex = -1;
  let suggestDebounceTimer = null;
  let pendingRequest = null;
  let composing = false;

  searchSuggestionsSwitch.checked = enableSearchSuggestions;
  searchHistorySwitch.checked = enableSearchHistory;
  searchSuggestionsSwitch.addEventListener('change', () => {
    enableSearchSuggestions = searchSuggestionsSwitch.checked;
    hideSuggestions();
    StorageService.set('enable_online_suggestions', enableSearchSuggestions);
  });
  searchHistorySwitch.addEventListener('change', () => {
    enableSearchHistory = searchHistorySwitch.checked;
    hideSuggestions();
    StorageService.set('enable_search_history', enableSearchHistory);
  });

  async function addSearchHistoryItem(text) {
    if (!enableSearchHistory || !text || text.startsWith('/')) return;
    searchHistory = await StorageService.updateList('search_history', items =>
      [text, ...items.filter(item => item !== text)].slice(0, 20));
  }

  async function deleteSearchHistoryItem(itemToDelete, event) {
    event.stopPropagation();
    cancelPendingSuggestions();
    selectedSuggestionIndex = -1;
    searchHistory = await StorageService.updateList('search_history', items =>
      items.filter(item => item !== itemToDelete));
    refreshVisibleHistory();
  }

  function webAddress(text) {
    if (!text || /\s/.test(text)) return null;
    const explicit = /^https?:\/\//i.test(text);
    const local = /^(?:localhost|(?:\d{1,3}\.){3}\d{1,3}|\[[\da-f:]+\])(?=[:/?#]|$)/i.test(text);
    if (!explicit && !local && !/^(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,}(?=[:/?#]|$)/u.test(text)) return null;
    try {
      const url = new URL(explicit ? text : (local ? 'http://' : 'https://') + text);
      return url.href;
    } catch {
      return null;
    }
  }

  function suggestionUrl(query) {
    // 只使用当前引擎自己的联想服务，网址和局域网地址不参与联想
    if (!enableSearchSuggestions || webAddress(query) ||
        /^(?:https?:|localhost\b|\d{1,3}\.\d{1,3}\.|\[)|@/i.test(query)) return null;
    const q = encodeURIComponent(query);
    switch (currentActiveEngine) {
      case 'baidu': return 'https://suggestion.baidu.com/su?wd=' + q + '&action=opensearch&ie=utf-8';
      case 'bing': return 'https://api.bing.com/osjson.aspx?query=' + q;
      case 'google': return 'https://suggestqueries.google.com/complete/search?client=chrome&q=' + q;
      default: return null;
    }
  }

  function cancelPendingSuggestions() {
    clearTimeout(suggestDebounceTimer);
    pendingRequest?.abort();
    pendingRequest = null;
  }

  function hideSuggestions() {
    cancelPendingSuggestions();
    suggestionsList.inert = false;
    searchSuggestionsPopover.classList.add('hidden');
    selectedSuggestionIndex = -1;
    currentSuggestions = [];
  }

  function displaySuggestions(history, keywords = []) {
    const remote = keywords.filter(word => typeof word === 'string' && !history.includes(word)).slice(0, 6);
    const next = [
      ...history.map(text => ({ type: 'history', text })),
      ...remote.map(text => ({ type: 'suggest', text }))
    ];
    if (!suggestionsList.inert && selectedSuggestionIndex === -1 && next.length === currentSuggestions.length &&
        next.every(({ text, type }, i) => currentSuggestions[i].type === type && currentSuggestions[i].text === text)) return;
    if (suggestionsList.inert) suggestionsList.inert = false;
    currentSuggestions = next;
    selectedSuggestionIndex = -1;
    searchSuggestionsPopover.classList.toggle('hidden', !currentSuggestions.length);
    if (!currentSuggestions.length) return;
    const title = !remote.length ? '历史搜索记录'
      : history.length ? '历史与搜索建议' : '搜索引擎联想';
    if (suggestionsHeaderTitle.textContent !== title) suggestionsHeaderTitle.textContent = title;
    renderSuggestionsList();
    suggestionsList.scrollTop = 0;
  }

  function matchingHistory(val) {
    if (!enableSearchHistory) return [];
    const query = val.toLowerCase();
    return searchHistory.filter(h => typeof h === 'string' && h.toLowerCase().includes(query)).slice(0, val ? 3 : 8);
  }

  function refreshVisibleHistory() {
    // 其他标签页写入历史时，不重发查询，也不打断当前的键盘选择
    if (!enableSearchHistory || searchSuggestionsPopover.classList.contains('hidden') || selectedSuggestionIndex !== -1) return;
    const remote = currentSuggestions.filter(item => item.type === 'suggest').map(item => item.text);
    displaySuggestions(matchingHistory(mainInput.value.trim()), remote);
  }

  function updateSuggestionsView() {
    cancelPendingSuggestions();
    const val = mainInput.value.trim();
    if (composing || val.startsWith('/')) {
      hideSuggestions();
      return;
    }

    const history = matchingHistory(val);
    const url = val && suggestionUrl(val);
    // 连续输入时保留已展开的联想面板，等待期间不能点击或提交上一轮的结果
    if (url && !history.length && !searchSuggestionsPopover.classList.contains('hidden')) {
      suggestionsList.inert = true;
      selectedSuggestionIndex = -1;
      currentSuggestions = [];
      suggestionsHeaderTitle.textContent = '搜索引擎联想';
    } else {
      displaySuggestions(history);
    }
    if (!url) return;

    const engine = currentActiveEngine;
    suggestDebounceTimer = setTimeout(async () => {
      const controller = new AbortController();
      pendingRequest = controller;
      const timeout = setTimeout(() => controller.abort(), 1200);
      try {
        const res = await fetch(url, {
          signal: controller.signal, credentials: 'omit', cache: 'no-store',
          referrerPolicy: 'no-referrer', redirect: 'error'
        });
        if (!res.ok) return;
        const data = await res.json();
        if (controller.signal.aborted || engine !== currentActiveEngine || mainInput.value.trim() !== val) return;
        if (Array.isArray(data?.[1])) displaySuggestions(matchingHistory(val), data[1]);
      } catch {
        // 联想超时、取消或离线时继续使用已显示的本地结果
      } finally {
        clearTimeout(timeout);
        if (pendingRequest === controller) {
          pendingRequest = null;
          if (suggestionsList.inert) hideSuggestions();
        }
      }
    }, 50);
  }

  function renderSuggestionsList() {
    // 本地匹配与远程结果分两次到达，复用同一位置上类型不变的行
    while (suggestionsList.children.length > currentSuggestions.length) {
      suggestionsList.lastElementChild.remove();
    }
    currentSuggestions.forEach((item, index) => {
      const isHistory = item.type === 'history';
      const row = suggestionsList.children[index];
      if (row && row.classList.contains('is-history') === isHistory) {
        row.classList.remove('selected');
        const label = row.querySelector('.suggestion-text');
        if (label.textContent !== item.text) label.textContent = item.text;
        return;
      }
      const li = document.createElement('li');
      li.className = isHistory ? 'suggestion-item is-history' : 'suggestion-item';
      const iconSvg = isHistory
        ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`
        : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;

      li.innerHTML = `
        <div class="suggestion-item-left">
          <div class="suggestion-icon">${iconSvg}</div>
          <span class="suggestion-text"></span>
        </div>
        <div class="suggestion-item-right">
          ${isHistory ? `<button class="suggestion-delete-btn" title="删除此条记录" aria-label="删除记录">✕</button>` : `<span class="suggestion-type-badge">联想</span>`}
        </div>
      `;

      li.querySelector('.suggestion-text').textContent = item.text;
      if (row) row.replaceWith(li);
      else suggestionsList.appendChild(li);
    });
  }

  suggestionsList.addEventListener('click', event => {
    const row = event.target.closest('.suggestion-item');
    if (!row) return;
    const text = row.querySelector('.suggestion-text').textContent;
    if (event.target.closest('.suggestion-delete-btn')) {
      deleteSearchHistoryItem(text, event);
      return;
    }
    mainInput.value = text;
    hideSuggestions();
    executeSearchOrAction();
  });

  // 4. 输入框状态检测与交互
  function handleInputChange(event) {
    shortcutStrip.refresh();
    if (composing || event?.isComposing) return;
    const value = mainInput.value;
    if (value.trim().length > 0) {
      sendBtn.classList.add('active');
    } else {
      sendBtn.classList.remove('active');
    }

    if (value.trimStart().startsWith('/')) {
      hideSuggestions();
      const command = value.trimStart().toLowerCase().split(/\s+/, 1)[0];
      const exact = COMMANDS.find(c => c.cmd === command);
      const keyword = command.slice(1);
      filteredCommands = exact ? [exact] : COMMANDS.filter(c =>
        [c.cmd, c.name, c.desc].some(field => field.toLowerCase().includes(keyword)));
      showPalette();
    } else {
      hidePalette();
      updateSuggestionsView();
    }
  }

  mainInput.addEventListener('input', handleInputChange);
  mainInput.addEventListener('compositionstart', () => {
    composing = true;
    hidePalette();
    hideSuggestions();
  });
  mainInput.addEventListener('compositionend', () => {
    composing = false;
    if (document.activeElement === mainInput) handleInputChange();
  });
  mainInput.addEventListener('focus', handleInputChange);
  mainInput.addEventListener('blur', () => {
    if (suggestionsList.inert) hideSuggestions();
    else cancelPendingSuggestions();
  });

  // 5. 斜杠面板渲染
  let renderedCommands;
  function renderPaletteList() {
    if (renderedCommands?.length === filteredCommands.length &&
        filteredCommands.every((cmd, index) => cmd === renderedCommands[index])) {
      paletteList.querySelector('.selected')?.classList.remove('selected');
      paletteList.children[selectedPaletteIndex]?.classList.toggle('selected', !!filteredCommands.length);
      return;
    }
    renderedCommands = filteredCommands;
    paletteList.innerHTML = '';
    if (filteredCommands.length === 0) {
      paletteList.innerHTML = `<li style="padding: 16px; text-align: center; color: var(--text-tertiary); font-size: 13px;">未找到匹配的快捷指令</li>`;
      return;
    }

    filteredCommands.forEach((cmdItem, index) => {
      const li = document.createElement('li');
      li.className = `palette-item ${index === selectedPaletteIndex ? 'selected' : ''}`;
      li.innerHTML = `
        <div class="palette-item-left">
          <div class="palette-icon">${cmdItem.icon}</div>
          <div class="palette-info">
            <div class="palette-title">
              ${cmdItem.name}
              <span class="palette-cmd-tag">${cmdItem.cmd}</span>
            </div>
            <div class="palette-desc">${cmdItem.desc}</div>
          </div>
        </div>
        <div class="palette-shortcut-badge">↵ 回车</div>
      `;
      li.addEventListener('click', () => {
        executeCommandItem(cmdItem);
      });
      paletteList.appendChild(li);
    });
  }

  function showPalette() {
    selectedPaletteIndex = 0;
    renderPaletteList();
    slashPalette.classList.remove('hidden');
    paletteList.scrollTop = 0;
  }

  function hidePalette() {
    slashPalette.classList.add('hidden');
  }

  function executeCommandItem(cmdItem) {
    const rawVal = mainInput.value.trim();
    const parts = rawVal.split(/\s+/);
    let query = '';
    if (parts.length > 1) {
      query = parts.slice(1).join(' ').trim();
    }

    // 针对系统工具类直达页面
    const isDirectSystemCmd = ['/bm', '/hist', '/ext', '/dl'].includes(cmdItem.cmd);
    if (isDirectSystemCmd) {
      hidePalette();
      cmdItem.action('');
      return;
    }

    // 针对搜索/翻译类指令（如 /bili, /yt, /trans 等）：
    // 若已有搜索词，直接执行搜索；
    // 若尚无搜索词，将指令填入输入框并聚焦末尾，等待用户输入搜索词，避免空跳转
    if (query) {
      hidePalette();
      cmdItem.action(query);
    } else {
      mainInput.value = `${cmdItem.cmd} `;
      hidePalette();
      mainInput.focus();
      const len = mainInput.value.length;
      mainInput.setSelectionRange(len, len);
      handleInputChange();
    }
  }

  // 6. 搜索执行逻辑
  async function executeSearchOrAction() {
    if (composing) return;
    const text = mainInput.value.trim();
    if (!text) {
      mainInput.focus();
      return;
    }

    // 优先：如果正打开且有命令选中
    if (!slashPalette.classList.contains('hidden') && filteredCommands[selectedPaletteIndex]) {
      executeCommandItem(filteredCommands[selectedPaletteIndex]);
      return;
    }

    // 面板收起后，完整命令仍可用回车执行
    if (text.startsWith('/')) {
      const command = text.split(/\s+/, 1)[0].toLowerCase();
      const matched = COMMANDS.find(c => c.cmd === command);
      if (matched) {
        executeCommandItem(matched);
        return;
      }
    }

    // 页面跳转前完成历史写入，避免销毁页面时丢失尚未取得锁的操作
    const targetUrl = webAddress(text) || getActiveEngineExecutor().url(text);
    hideSuggestions();
    await addSearchHistoryItem(text).catch(error => console.warn('History write error:', error));
    window.location.href = targetUrl;
  }

  function highlightOption(list, index) {
    shortcutStrip.refresh();
    list.querySelector('.selected')?.classList.remove('selected');
    const option = list.children[index];
    option.classList.add('selected');
    option.scrollIntoView({ block: 'nearest' });
  }

  // 缩放窗口或切换快捷栏时，列表可用高度会变，键盘选中项仍需可见
  const listObserver = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      if (contentRect.height > 0 && !target.inert) {
        target.querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
      }
    }
  });
  listObserver.observe(paletteList);
  listObserver.observe(suggestionsList);

  // 键盘快捷控制
  mainInput.addEventListener('keydown', (e) => {
    if (composing || isComposing(e)) return;
    // /面板展开时的上下方向键与回车切换
    if (!slashPalette.classList.contains('hidden') && filteredCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedPaletteIndex = (selectedPaletteIndex + 1) % filteredCommands.length;
        highlightOption(paletteList, selectedPaletteIndex);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedPaletteIndex = (selectedPaletteIndex - 1 + filteredCommands.length) % filteredCommands.length;
        highlightOption(paletteList, selectedPaletteIndex);
        return;
      }
      if (e.key === 'Escape') {
        hidePalette();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        executeSearchOrAction();
        return;
      }
    }

    // 搜索建议与历史浮层展开时的上下方向键与回车切换
    if (!searchSuggestionsPopover.classList.contains('hidden') && currentSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedSuggestionIndex = (selectedSuggestionIndex + 1) % currentSuggestions.length;
        mainInput.value = currentSuggestions[selectedSuggestionIndex].text;
        cancelPendingSuggestions();
        highlightOption(suggestionsList, selectedSuggestionIndex);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedSuggestionIndex = selectedSuggestionIndex <= 0 ? currentSuggestions.length - 1 : selectedSuggestionIndex - 1;
        mainInput.value = currentSuggestions[selectedSuggestionIndex].text;
        cancelPendingSuggestions();
        highlightOption(suggestionsList, selectedSuggestionIndex);
        return;
      }
      if (e.key === 'Escape') {
        hideSuggestions();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (selectedSuggestionIndex >= 0 && currentSuggestions[selectedSuggestionIndex]) {
          mainInput.value = currentSuggestions[selectedSuggestionIndex].text;
        }
        hideSuggestions();
        executeSearchOrAction();
        return;
      }
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      executeSearchOrAction();
    }
  });

  sendBtn.addEventListener('click', executeSearchOrAction);

  // 全局快捷键
  document.addEventListener('keydown', (e) => {
    if (composing || isComposing(e)) return;
    const isEditing = document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName);

    if (e.key === '/' && !isEditing) {
      e.preventDefault();
      mainInput.focus();
      mainInput.value = '/';
      handleInputChange();
      return;
    }

    if (e.key === 'Escape') {
      hidePalette();
      hideSuggestions();
      if (engineMenu) {
        engineMenu.classList.add('hidden');
        hideCustomEngineForm();
      }
      if (bentoMenu) bentoMenu.classList.add('hidden');
      if (themeSettings) themeSettings.classList.add('hidden');
    }
  });

  // 7. 引擎切换下拉菜单与多自定义引擎管理
  function selectEngine(engineKey) {
    hideSuggestions();
    updateEngineDisplay(engineKey);
    ThemeManager.defaultEngine = engineKey;
    StorageService.set('default_engine', engineKey);
    engineMenu.classList.add('hidden');
    hideCustomEngineForm();
    mainInput.focus();
  }

  engineSelectorChip.addEventListener('click', (e) => {
    e.stopPropagation();
    hideSuggestions();
    hidePalette();
    hideCustomEngineForm();
    engineMenu.classList.toggle('hidden');
    bentoMenu.classList.add('hidden');
    themeSettings.classList.add('hidden');
  });

  // 绑定系统预设基础 4 个引擎项
  document.querySelectorAll('#engineMenu .engine-option:not(.custom-engine-item)').forEach(opt => {
    opt.addEventListener('click', () => {
      const engineKey = opt.getAttribute('data-engine');
      selectEngine(engineKey);
    });
  });

  function showCustomEngineForm(itemToEdit = null) {
    if (!customEngineForm) return;
    customEngineForm.classList.remove('hidden');
    if (itemToEdit) {
      editingEngineId = itemToEdit.id;
      if (customEngineFormTitle) customEngineFormTitle.textContent = '编辑自定义搜索引擎';
      if (customEngineNameInput) customEngineNameInput.value = itemToEdit.name;
      if (customEngineUrlInput) customEngineUrlInput.value = itemToEdit.url;
    } else {
      editingEngineId = null;
      if (customEngineFormTitle) customEngineFormTitle.textContent = '添加自定义搜索引擎';
      if (customEngineNameInput) customEngineNameInput.value = '';
      if (customEngineUrlInput) customEngineUrlInput.value = '';
    }
    (itemToEdit ? customEngineUrlInput : customEngineNameInput).focus();
  }

  function hideCustomEngineForm() {
    if (customEngineForm) {
      customEngineForm.classList.add('hidden');
      editingEngineId = null;
    }
  }

  async function saveCustomEngine() {
    let url = customEngineUrlInput ? customEngineUrlInput.value.trim() : '';
    if (!url) {
      if (customEngineUrlInput) customEngineUrlInput.focus();
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      url = 'https://' + url;
    }

    let name = customEngineNameInput ? customEngineNameInput.value.trim() : '';
    if (!name) {
      try {
        name = new URL(url).hostname.replace(/^www\./, '');
      } catch (e) {
        name = '自定义';
      }
    }

    const id = editingEngineId || 'ce_' + crypto.randomUUID();
    customEngines = await saveItem('custom_engines', { id, name, url }, !!editingEngineId);
    renderCustomEngines();
    if (customEngines.some(engine => engine.id === id)) selectEngine(id);
    else hideCustomEngineForm();
  }

  async function deleteCustomEngine(id) {
    const wasActive = currentActiveEngine === id;
    customEngines = await StorageService.updateList('custom_engines', items => items.filter(c => c.id !== id));
    if (wasActive) selectEngine('google');
    renderCustomEngines();
  }

  if (customEngineAddBtn) {
    customEngineAddBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showCustomEngineForm();
    });
  }

  if (customEngineCancelBtn) {
    customEngineCancelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      hideCustomEngineForm();
    });
  }

  if (customEngineSaveBtn) {
    customEngineSaveBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      saveCustomEngine();
    });
  }

  if (customEngineUrlInput) {
    customEngineUrlInput.addEventListener('keydown', (e) => {
      if (isComposing(e)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        saveCustomEngine();
      }
    });
  }

  if (customEngineNameInput) {
    customEngineNameInput.addEventListener('keydown', (e) => {
      if (isComposing(e)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (customEngineUrlInput) customEngineUrlInput.focus();
      }
    });
  }

  // 8. Bento 自定义常用快捷站点管理
  let customShortcuts = Array.isArray(settings.custom_shortcuts) ? settings.custom_shortcuts : [];
  const shortcutStrip = initShortcutStrip(settings.shortcut_mode, () => customShortcuts, add => {
    bentoBtn.click();
    if (add) showBentoForm();
  });
  let renderedShortcuts;

  function setShortcuts(items) {
    if (items.length === customShortcuts.length && items.every((item, index) => {
      const old = customShortcuts[index];
      return item.id === old.id && item.name === old.name && item.url === old.url && item.icon === old.icon;
    })) return;
    customShortcuts = items;
    shortcutStrip.refresh();
    if (!bentoMenu.classList.contains('hidden')) renderBentoShortcuts();
    else bentoGrid.replaceChildren();
  }

  function renderBentoShortcuts() {
    if (renderedShortcuts === customShortcuts) return;
    renderedShortcuts = customShortcuts;
    bentoGrid.innerHTML = '';
    if (customShortcuts.length === 0) {
      bentoGrid.classList.add('is-empty');
      bentoGrid.innerHTML = `
        <div class="bento-empty-state">
          <span>暂无自定义快捷站点</span>
          <button type="button" class="bento-empty-add-btn" id="bentoEmptyAddBtn">+ 点击添加站点</button>
        </div>
      `;
      const emptyAddBtn = document.getElementById('bentoEmptyAddBtn');
      if (emptyAddBtn) {
        emptyAddBtn.addEventListener('click', () => {
          showBentoForm();
        });
      }
      return;
    }

    bentoGrid.classList.remove('is-empty');

    let draggedShortcutId = null;

    customShortcuts.forEach(item => {
      const el = document.createElement('div');
      el.className = 'bento-app-item';
      el.dataset.id = item.id;
      el.setAttribute('draggable', 'true');
      el.innerHTML = `
        <div class="bento-item-actions">
          <button type="button" class="bento-item-btn edit" title="编辑" aria-label="编辑">✎</button>
          <button type="button" class="bento-item-btn delete" title="删除" aria-label="删除">✕</button>
        </div>
      `;
      el.append(createShortcutLink(item));

      // 拖拽排序事件监听
      el.addEventListener('dragstart', (e) => {
        if (e.target.closest('.bento-item-actions')) {
          e.preventDefault();
          return;
        }
        draggedShortcutId = item.id;
        el.classList.add('is-dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
      });

      el.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (draggedShortcutId && draggedShortcutId !== item.id) {
          el.classList.add('drag-over');
        }
      });

      el.addEventListener('dragleave', () => {
        el.classList.remove('drag-over');
      });

      el.addEventListener('drop', async (e) => {
        e.preventDefault();
        el.classList.remove('drag-over');
        if (!draggedShortcutId || draggedShortcutId === item.id) return;

        const sourceId = draggedShortcutId;
        setShortcuts(await StorageService.updateList('custom_shortcuts',
          items => moveItem(items, sourceId, item.id)));
      });

      el.addEventListener('dragend', () => {
        draggedShortcutId = null;
        document.querySelectorAll('.bento-app-item').forEach(itemEl => {
          itemEl.classList.remove('is-dragging', 'drag-over');
        });
      });

      // 编辑与删除按钮事件
      const editBtn = el.querySelector('.bento-item-btn.edit');
      if (editBtn) {
        editBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          showBentoForm(item);
        });
      }

      const delBtn = el.querySelector('.bento-item-btn.delete');
      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          removeShortcut(item.id);
        });
      }

      bentoGrid.appendChild(el);
    });
  }

  function showBentoForm(itemToEdit = null) {
    if (itemToEdit) {
      editingShortcutId = itemToEdit.id;
      if (bentoFormTitle) bentoFormTitle.textContent = '编辑常用站点';
      shortcutNameInput.value = itemToEdit.name || '';
      shortcutUrlInput.value = itemToEdit.url || '';
      if (shortcutIconInput) shortcutIconInput.value = itemToEdit.icon || '';
    } else {
      editingShortcutId = null;
      if (bentoFormTitle) bentoFormTitle.textContent = '添加常用站点';
      shortcutNameInput.value = '';
      shortcutUrlInput.value = '';
      if (shortcutIconInput) shortcutIconInput.value = '';
    }
    bentoAddForm.classList.remove('hidden');
    shortcutNameInput.focus();
  }

  function hideBentoForm() {
    editingShortcutId = null;
    bentoAddForm.classList.add('hidden');
    shortcutNameInput.value = '';
    shortcutUrlInput.value = '';
    if (shortcutIconInput) shortcutIconInput.value = '';
  }

  async function saveShortcut() {
    let rawUrl = shortcutUrlInput.value.trim();
    if (!rawUrl) {
      shortcutUrlInput.focus();
      return;
    }
    if (!/^https?:\/\//i.test(rawUrl)) {
      rawUrl = 'https://' + rawUrl;
    }

    let name = shortcutNameInput.value.trim();
    if (!name) {
      try {
        name = new URL(rawUrl).hostname.replace(/^www\./, '');
      } catch (e) {
        name = rawUrl;
      }
    }

    const item = {
      id: editingShortcutId || 'sc_' + crypto.randomUUID(),
      name, url: rawUrl, icon: shortcutIconInput.value.trim()
    };
    setShortcuts(await saveItem('custom_shortcuts', item, !!editingShortcutId));
    hideBentoForm();
  }

  async function removeShortcut(id) {
    setShortcuts(await StorageService.updateList('custom_shortcuts', items => items.filter(s => s.id !== id)));
  }

  if (bentoAddToggleBtn) {
    bentoAddToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (bentoAddForm.classList.contains('hidden')) {
        showBentoForm();
      } else {
        hideBentoForm();
      }
    });
  }

  if (bentoCancelBtn) {
    bentoCancelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      hideBentoForm();
    });
  }

  if (bentoSaveBtn) {
    bentoSaveBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      saveShortcut();
    });
  }

  if (shortcutUrlInput) {
    shortcutUrlInput.addEventListener('keydown', (e) => {
      if (isComposing(e)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        saveShortcut();
      }
    });
  }
  if (shortcutNameInput) {
    shortcutNameInput.addEventListener('keydown', (e) => {
      if (isComposing(e)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        shortcutUrlInput.focus();
      }
    });
  }
  if (shortcutIconInput) {
    shortcutIconInput.addEventListener('keydown', (e) => {
      if (isComposing(e)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        saveShortcut();
      }
    });
  }

  // 点击展开/收起 Bento 面板
  bentoBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hideSuggestions();
    hidePalette();
    bentoMenu.classList.toggle('hidden');
    if (!bentoMenu.classList.contains('hidden')) renderBentoShortcuts();
    engineMenu.classList.add('hidden');
    themeSettings.classList.add('hidden');
  });



  // 10. 右下角个性化与主题面板
  themeToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hideSuggestions();
    hidePalette();
    themeSettings.classList.toggle('hidden');
    engineMenu.classList.add('hidden');
    bentoMenu.classList.add('hidden');
  });

  window.addEventListener('toggle-theme-modal', () => {
    themeSettings.classList.toggle('hidden');
  });

  document.querySelectorAll('.color-dot').forEach(dot => {
    dot.addEventListener('click', () => {
      const color = dot.getAttribute('data-color');
      ThemeManager.applyAccent(color, true);
    });
  });



  if (darkModeSwitch) {
    darkModeSwitch.checked = ThemeManager.currentMode === 'dark';
    darkModeSwitch.addEventListener('change', () => {
      ThemeManager.applyMode(darkModeSwitch.checked ? 'dark' : 'light');
    });
  }


  // 同步其他新标签页的变更，不把收到的偏好再次写回
  StorageService.subscribe(changes => {
    if ('theme_mode' in changes) {
      darkModeSwitch.checked = changes.theme_mode === 'dark';
      if (changes.theme_mode !== ThemeManager.currentMode) {
        ThemeManager.applyMode(changes.theme_mode || 'light', false);
      }
    }
    if ('theme_accent' in changes && changes.theme_accent !== ThemeManager.currentAccent) {
      ThemeManager.applyAccent(changes.theme_accent || '#ff6e26', false);
    }
    if ('shortcut_mode' in changes) shortcutStrip.setMode(changes.shortcut_mode);
    if ('custom_shortcuts' in changes) setShortcuts(changes.custom_shortcuts || []);
    if ('custom_engines' in changes) {
      customEngines = changes.custom_engines || [];
      renderCustomEngines();
    }
    if ('default_engine' in changes || 'custom_engines' in changes) {
      const engine = changes.default_engine ?? currentActiveEngine;
      if (engine !== currentActiveEngine || !ENGINES[engine]) hideSuggestions();
      updateEngineDisplay(engine);
      ThemeManager.defaultEngine = currentActiveEngine;
    }
    if ('enable_online_suggestions' in changes || 'enable_search_history' in changes) {
      enableSearchSuggestions = changes.enable_online_suggestions ?? enableSearchSuggestions;
      enableSearchHistory = changes.enable_search_history ?? enableSearchHistory;
      searchSuggestionsSwitch.checked = enableSearchSuggestions;
      searchHistorySwitch.checked = enableSearchHistory;
      hideSuggestions();
    }
    if ('search_history' in changes) {
      searchHistory = Array.isArray(changes.search_history) ? changes.search_history : [];
      refreshVisibleHistory();
    }
  });

  // 11. 全局点击外部区域自动收起弹出层 (Light Dismiss)
  document.addEventListener('click', (e) => {
    if (!slashPalette.contains(e.target) && e.target !== mainInput) {
      hidePalette();
    }
    if (searchSuggestionsPopover && !searchSuggestionsPopover.contains(e.target) && e.target !== mainInput) {
      hideSuggestions();
    }
    if (!engineMenu.contains(e.target) && !engineSelectorChip.contains(e.target)) {
      engineMenu.classList.add('hidden');
      hideCustomEngineForm();
    }
    if (!bentoMenu.contains(e.target) && !bentoBtn.contains(e.target)) {
      bentoMenu.classList.add('hidden');
    }
    if (!themeSettings.contains(e.target) && !themeToggleBtn.contains(e.target)) {
      themeSettings.classList.add('hidden');
    }
  });
});
