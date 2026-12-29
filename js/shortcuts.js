// 首页与管理面板共用同一份站点数据和图标处理
function createShortcutLink(item) {
  const link = document.createElement('a');
  link.className = 'bento-app-link';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.draggable = false;
  if (/^https?:\/\//i.test(item.url)) link.href = item.url;

  const icon = document.createElement('span');
  icon.className = 'bento-app-icon';
  const label = document.createElement('span');
  label.className = 'bento-app-name';
  label.textContent = label.title = item.name;
  link.append(icon, label);

  function showInitial() {
    const initial = document.createElement('span');
    initial.className = 'bento-fallback-icon';
    initial.textContent = Array.from(item.name || link.hostname || '?')[0].toUpperCase();
    icon.replaceChildren(initial);
  }

  let src = (item.icon || '').trim();
  if (src && !/^(?:https?:\/\/|data:image\/)/i.test(src)) {
    icon.textContent = src;
    return link;
  }
  // 自动图标只查浏览器本地缓存，未命中时不向第三方或目标站点发请求
  if (!src && globalThis.chrome?.runtime?.getURL && link.href) {
    const url = new URL(chrome.runtime.getURL('/_favicon/'));
    url.searchParams.set('pageUrl', link.origin + '/');
    url.searchParams.set('size', '64');
    src = url.href;
  }
  if (src) {
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', showInitial, { once: true });
    img.src = src;
    icon.append(img);
  } else {
    showInitial();
  }
  return link;
}

function initShortcutStrip(savedMode, getItems, openManager) {
  const strip = document.getElementById('shortcutStrip');
  const input = document.getElementById('mainInput');
  const modes = document.querySelectorAll('input[name="shortcutMode"]');
  const hints = {
    minimal: '点击搜索框左下角的图标查看站点',
    quick: '在搜索框下方显示一排常用站点',
    auto: '输入时收起站点，清空后恢复'
  };
  let mode;
  let capacity = 0;
  let renderedItems;

  function refresh() {
    const items = getItems();
    const hidden = mode === 'minimal' || (mode === 'auto' && input.value !== '');
    if (strip.hidden !== hidden) strip.hidden = hidden;
    if (strip.hidden || capacity === 0 || items === renderedItems) return;

    const overflow = items.length > capacity;
    const visible = items.slice(0, overflow ? capacity - 1 : capacity);
    strip.replaceChildren(...visible.map(createShortcutLink));
    if (!items.length || overflow) {
      const button = document.createElement('button');
      button.className = 'bento-app-link shortcut-more';
      button.type = 'button';
      button.innerHTML = '<span class="bento-app-icon" aria-hidden="true"></span><span class="bento-app-name"></span>';
      button.firstElementChild.textContent = overflow ? '•••' : '+';
      button.lastElementChild.textContent = overflow ? '全部站点' : '添加站点';
      button.addEventListener('click', event => {
        event.stopPropagation();
        openManager(!overflow);
      });
      strip.append(button);
    }
    renderedItems = items;
  }

  function setMode(value) {
    mode = Object.hasOwn(hints, value) ? value : 'minimal';
    for (const option of modes) option.checked = option.value === mode;
    document.getElementById('shortcutModeHint').textContent = hints[mode];
    refresh();
  }

  for (const option of modes) {
    option.addEventListener('change', () => {
      setMode(option.value);
      StorageService.set('shortcut_mode', mode);
    });
  }
  setMode(savedMode);
  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    entry.target.classList.toggle('compact', height < 245);
    entry.target.classList.toggle('tiny', height < 124);
    const next = Math.max(2, Math.min(8, Math.floor(width / 80)));
    if (capacity === next) return;
    capacity = next;
    renderedItems = null;
    refresh();
  });
  observer.observe(strip.parentElement);
  return { refresh, setMode };
}
