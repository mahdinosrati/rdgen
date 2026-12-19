'use strict';
const repository = 'mahdinosrati/rdgen';
const workflow = 'generator-windows.yml';
const builderForm = document.getElementById('myForm');
const buildStatus = document.getElementById('build-status');

function setBuildStatus(message) {
  buildStatus.textContent = message;
  const nearby = document.getElementById('generate-status');
  if (nearby) nearby.textContent = message;
}
function toBase64(value) {
  const bytes = new Uint8Array(value);
  let text = '';
  for (let offset = 0; offset < bytes.length; offset += 32768) text += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  return btoa(text);
}
async function encryptConfig(json) {
  const response = await fetch('build-key.json');
  if (!response.ok) throw new Error('Build encryption is not configured.');
  const publicKey = await crypto.subtle.importKey('jwk', await response.json(), {name: 'RSA-OAEP', hash: 'SHA-256'}, false, ['encrypt']);
  const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('rdgen-config-v1')}, key, new TextEncoder().encode(json));
  const wrapped = await crypto.subtle.encrypt({name: 'RSA-OAEP'}, publicKey, await crypto.subtle.exportKey('raw', key));
  return {version: 1, key: toBase64(wrapped), iv: toBase64(iv), data: toBase64(data)};
}

function networkPreview() {
  const host = document.getElementById('id_serverIP').value.trim() || 'rs-ny.rustdesk.com';
  const port = document.getElementById('id_serverPort').value || '21116';
  let api = document.getElementById('id_apiServer').value.trim();
  if (api && !api.includes('://')) api = 'http://' + api;
  document.getElementById('network-preview').textContent = JSON.stringify({
    'custom-rendezvous-server': (host.includes(':') && !host.startsWith('[') ? `[${host}]` : host) + ':' + port,
    key: document.getElementById('id_key').value.trim() || (host === 'rs-ny.rustdesk.com' ? 'OeVuKk5nlHiXp+APNn0Y3pC1Iwpwn44JGqrQCsWqmBw=' : ''),
    'relay-server': document.getElementById('id_relayServer').value.trim(),
    'api-server': api.replace(/\/$/, '')
  }, null, 2);
}

async function buildConfig() {
  if (!builderForm.reportValidity()) throw new Error('Please complete the highlighted fields.');
  const config = await saveFormData(false);
  if (!config) throw new Error('A configuration filename is required.');
  if (config.platform !== 'windows') throw new Error('Standalone builds currently support Windows 64-bit. Use Save Configuration for other platforms.');
  if (config.appname) {
    config.appname = config.appname.replace(/\s+/g, '').replace(/_/g, '-');
    if (!/^[A-Za-z0-9-]+$/.test(config.appname)) throw new Error('Windows app name must contain English letters, numbers or hyphens.');
    document.getElementById('id_appname').value = config.appname;
  }
  const port = String(config.serverPort || '21116');
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65532) throw new Error('Port must be between 1 and 65532.');
  for (const kind of ['icon', 'logo', 'privacy']) {
    if (config[kind + 'file']) delete config[kind + 'base64'];
  }
  const json = JSON.stringify(config);
  if (new TextEncoder().encode(json).length > 15000000) throw new Error('Configuration exceeds 15 MB. Use smaller PNG images.');
  return {config, json};
}

builderForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = builderForm.querySelector('button[type="submit"]');
  const tokenField = document.getElementById('github-token');
  const token = tokenField.value.trim();
  try {
    const {config, json} = await buildConfig();
    if (!token) {
      setBuildStatus('برای شروع ساخت، توکن GitHub با دسترسی نوشتن Actions و Contents را وارد کنید. ورود به حساب GitHub به‌تنهایی به این صفحه دسترسی ساخت نمی‌دهد.');
      tokenField.closest('details').open = true;
      tokenField.scrollIntoView({behavior: 'smooth', block: 'center'});
      tokenField.focus();
      return;
    }
    if (config.permanentPassword && !document.getElementById('password-artifact-consent').checked) throw new Error('رمز دائمی داخل فایل اجرایی قرار می‌گیرد و خوانندگان مخزن می‌توانند آن را استخراج کنند. رمز را حذف کنید یا تأیید مربوط به رمز را در بخش GitHub فعال کنید.');
    button.disabled = true;
    setBuildStatus('Encrypting configuration and images…');
    const envelope = await encryptConfig(json);
    await launch({envelope, version: config.version, appVersion: config.app_version || '', password: Boolean(config.permanentPassword)}, token);
  } catch (error) { setBuildStatus(error.message); }
  finally { button.disabled = false; }
});
document.getElementById('download-encrypted').addEventListener('click', async event => {
  event.preventDefault();
  const button = builderForm.querySelector('button[type="submit"]');
  try {
    const {config, json} = await buildConfig();
    if (config.permanentPassword && !document.getElementById('password-artifact-consent').checked) throw new Error('Confirm the permanent password notice before generating a public client.');
    button.disabled = true;
    setBuildStatus('Encrypting configuration and images…');
    const envelope = await encryptConfig(json);
    envelope.build_version = config.version;
    envelope.app_version = config.app_version || '';
    const url = URL.createObjectURL(new Blob([JSON.stringify(envelope)], {type: 'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'payload.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    document.getElementById('upload-instructions').hidden = false;
    setBuildStatus('فایل payload.json آماده شد. روی Upload to GitHub بزنید، همین فایل را انتخاب کنید و Commit changes را روی master انجام دهید. ساخت خودکار شروع می‌شود؛ توکن لازم نیست.');
    document.getElementById('upload-link').focus();
  } catch (error) { setBuildStatus(error.message); }
  finally { button.disabled = false; }
});
builderForm.addEventListener('input', networkPreview);
networkPreview();

const byId = id => document.getElementById(id);
const getToken = () => byId('github-token').value.trim();
const health = byId('actions-health');
const progressBox = byId('build-progress');
const disabledHelp = 'اجرای Actions غیرفعال است. صفحهٔ Actions را باز کنید و در صورت نمایش پیام فورک، Re-enable را بزنید.';
let disabledAtDispatch = false;
const openSteps = new Set();
let sending = false;
let refreshTimer;
let generation = 0;
let inspectedRun;
let pendingRef = '';

const clientWindow = document.querySelector('.client-window');
const colorFields = [...byId('brand-colors').querySelectorAll('[name]')];
const modeButton = byId('toggle-preview');
function updatePalette() {
  const dark = modeButton.getAttribute('aria-pressed') === 'true';
  clientWindow.classList.toggle('dark', dark);
  for (const field of colorFields) {
    const picker = field.previousElementSibling;
    const value = field.value.replace(/^#/, '');
    picker.value = /^[a-f0-9]{6}$/i.test(value) ? '#' + value : picker.defaultValue;
    clientWindow.style.setProperty('--' + field.name, picker.value);
  }
}
for (const field of colorFields) {
  field.previousElementSibling.addEventListener('input', event => {
    field.value = event.target.value.toUpperCase();
    updatePalette();
  });
  field.addEventListener('input', updatePalette);
}
modeButton.onclick = () => {
  const dark = modeButton.getAttribute('aria-pressed') !== 'true';
  modeButton.setAttribute('aria-pressed', String(dark));
  modeButton.textContent = dark ? 'پیش‌نمایش روشن' : 'پیش‌نمایش تیره';
  updatePalette();
};
byId('reset-colors').onclick = () => {
  for (const field of colorFields) field.value = '';
  updatePalette();
};

function renderClient() {
  updatePalette();
  const name = byId('id_appname').value.trim().replace(/\s+/g, '').replace(/_/g, '-') || 'RustDesk';
  byId('brand-title').textContent = byId('brand-name').textContent = name;
  byId('brand-file').textContent = (byId('id_exename').value || 'rustdesk') + '.exe · ' + byId('id_version').value;
  for (const kind of ['icon', 'logo']) {
    const src = byId(kind + '-preview').querySelector('img')?.src || '';
    const image = byId('brand-' + kind);
    image.hidden = !src.startsWith('data:image/png;base64,');
    if (!image.hidden && image.src !== src) image.src = src;
  }
  const direction = builderForm.elements.namedItem('direction')?.value;
  byId('incoming-demo').hidden = direction === 'outgoing';
  byId('outgoing-demo').hidden = direction === 'incoming';
}

function requestError(code, message) {
  if (/actions (has been|is) disabled/i.test(message)) {
    disabledAtDispatch = true;
    health.textContent = disabledHelp;
    return disabledHelp;
  }
  if (code === 401) return 'توکن نامعتبر یا منقضی شده است. توکن تازه وارد کنید.';
  if (/rate limit/i.test(message)) return 'سقف درخواست‌های GitHub پر شده است. کمی بعد دوباره تلاش کنید.';
  if (code === 403 || code === 404) return 'دسترسی مخزن را بررسی کنید. برای ساخت، مجوز خواندن و نوشتن Actions و Contents لازم است.';
  if (code === 422) return 'GitHub ورودی را نپذیرفت. نسخه و وضعیت گردش‌کار را بررسی کنید.';
  return 'خطای GitHub (' + code + ')؛ کمی بعد دوباره تلاش کنید.';
}

async function github(path, token, method = 'GET', body) {
  const headers = {Accept: 'application/vnd.github+json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch('https://api.github.com/repos/' + repository + '/' + path, {
      method, headers, body: JSON.stringify(body), cache: 'no-store'
    });
  } catch {
    throw new Error('ارتباط با GitHub قطع شد. پیش از تلاش مجدد، تاریخچه را بررسی کنید.');
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw Object.assign(new Error(requestError(response.status, detail.message || '')), {code: response.status});
  }
  return response.status === 204 ? null : response.json();
}

function storedBuilds(action) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rdgen-encrypted-builds-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('builds', {keyPath: 'ref'}).createIndex('created', 'created');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('builds', 'readwrite');
      const result = action(tx.objectStore('builds'));
      tx.oncomplete = () => resolve(result?.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

async function launch(input, token) {
  if (sending) return;
  if (!token) throw new Error('توکن GitHub را وارد کنید.');
  if (input.password && !byId('password-artifact-consent').checked) throw new Error('برای ساخت مجدد، وجود رمز دائمی در خروجی را تأیید کنید.');
  sending = true;
  const ref = 'rdgen-inputs/' + crypto.randomUUID();
  let created = false;
  let dispatching = false;
  try {
    const info = await github('actions/workflows/' + workflow, token);
    if (info.state !== 'active') throw new Error(disabledHelp);
    const head = await github('git/ref/heads/master', token);
    await github('git/refs', token, 'POST', {ref: 'refs/heads/' + ref, sha: head.object.sha});
    created = true;
    setBuildStatus('در حال ارسال تنظیمات رمزگذاری‌شده…');
    const content = toBase64(new TextEncoder().encode(JSON.stringify(input.envelope)));
    await github('contents/.rdgen-inputs/payload.json', token, 'PUT', {message: 'Temporary encrypted build input', branch: ref, content});
    dispatching = true;
    await github('actions/workflows/' + workflow + '/dispatches', token, 'POST', {
      ref: 'master', inputs: {version: input.version, config_ref: ref, config_json: '', app_version: input.appVersion, zip_url: ''}
    });
    disabledAtDispatch = false;
    inspectedRun = undefined;
    pendingRef = ref;
    setBuildStatus('درخواست ثبت شد. در انتظار شروع GitHub Actions…');
    try {
      await storedBuilds(store => {
        store.put({...input, ref, created: Date.now()});
        const list = store.index('created').getAllKeys();
        list.onsuccess = () => list.result.slice(0, -10).forEach(key => store.delete(key));
      });
    } catch { setBuildStatus('درخواست ثبت شد ولی مرورگر تنظیمات ساخت مجدد را ذخیره نکرد.'); }
    progressBox.scrollIntoView({block:'center'});
    refreshBuilds();
  } catch (error) {
    if (created && (!dispatching || (error.code >= 400 && error.code < 500))) {
      try { await github('git/refs/heads/' + ref, token, 'DELETE'); }
      catch { error.message += ' حذف شاخهٔ موقت ناموفق بود: ' + ref; }
    }
    throw error;
  } finally { sending = false; }
}

function element(tag, label) {
  const node = document.createElement(tag);
  node.textContent = label;
  return node;
}
function link(url, label) {
  const node = element('a', label);
  node.href = url;
  node.target = '_blank';
  node.rel = 'noopener';
  return node;
}
const states = {success:'موفق', failure:'ناموفق', cancelled:'لغو شد', timed_out:'پایان مهلت', in_progress:'در حال اجرا', queued:'در صف', pending:'در انتظار', waiting:'منتظر تأیید', skipped:'رد شد'};
const runState = run => states[run.conclusion || run.status] || run.conclusion || run.status;
function explainStep(name) {
  if (/custom client colors/i.test(name)) return 'رنگ‌های انتخابی با این نسخه سازگار نیستند. رنگ‌ها را بازنشانی کنید یا نسخه را تغییر دهید.';
  if (/sign|authenticode/i.test(name)) return 'امضای دیجیتال تأیید نشد. سرویس امضا، گواهی و مهر زمانی را بررسی کنید.';
  if (/checkout|download|fetch|install|setup|cache|precache/i.test(name)) return 'دریافت کد یا نصب ابزارها ناموفق بود. اتصال و نسخهٔ وابستگی‌ها را در گزارش بررسی کنید.';
  if (/decrypt|config|payload|input/i.test(name)) return 'خواندن تنظیمات ناموفق بود. فایل تنظیمات و کلید ساخت را بررسی کنید.';
  if (/verify|verification/i.test(name)) return 'خروجی بررسی نهایی را نگذرانده است. تنظیمات شبکه را بررسی کنید.';
  if (/msi|package|upload|artifact/i.test(name)) return 'بسته‌بندی یا بارگذاری خروجی انجام نشد. گزارش مرحله را باز کنید.';
  return 'ساخت در این مرحله متوقف شد. برای جزئیات روی شمارهٔ اجرا بزنید.';
}

function remainingTime(run, history, now = Date.now()) {
  if (run.status === 'completed') return '';
  if (run.status !== 'in_progress') return 'زمان باقی‌مانده پس از شروع اجرا محاسبه می‌شود.';
  const durations = history.filter(item => item.conclusion === 'success' && item.run_attempt === 1)
    .map(item => Date.parse(item.updated_at) - Date.parse(item.run_started_at))
    .filter(duration => duration > 0).slice(0, 7).sort((a, b) => a - b);
  const started = Date.parse(run.run_started_at);
  if (!durations.length || !Number.isFinite(started)) return 'برای تخمین زمان، سابقهٔ کافی در دسترس نیست.';
  const middle = Math.floor(durations.length / 2);
  const median = (durations[middle] + durations[durations.length - middle - 1]) / 2;
  const minutes = Math.ceil((median - Math.max(0, now - started)) / 60000);
  if (minutes <= 0) return 'ساخت بیشتر از زمان معمول طول کشیده و هنوز در حال اجراست.';
  return 'حدود ' + minutes.toLocaleString('fa-IR') + ' دقیقه باقی مانده · بر اساس ' +
    durations.length.toLocaleString('fa-IR') + ' ساخت موفق اخیر';
}

async function renderSteps(run, token, current, history) {
  const data = await github('actions/runs/' + run.id + '/jobs?per_page=100', token);
  if (current !== generation) return;
  const jobs = data.jobs;
  const done = jobs.filter(job => job.status === 'completed').length;
  const meter = element('progress', '');
  meter.max = jobs.length || 1;
  meter.value = done;
  progressBox.replaceChildren(link(run.html_url, '#' + run.run_number + ' · ' + runState(run)), meter);
  const estimate = remainingTime(run, history);
  if (estimate) progressBox.append(element('p', estimate));
  const finishedStep = name => jobs.some(job => job.steps?.some(step => step.name === name && step.conclusion === 'success'));
  if (finishedStep('Verify Windows Authenticode signatures')) {
    progressBox.append(element('p', 'امضای دیجیتال و مهر زمانی فایل‌های EXE و MSI تأیید شد.'));
  } else if (finishedStep('Report unsigned Windows output')) {
    progressBox.append(element('p', 'خروجی بدون امضای دیجیتال · سرویس امضا تنظیم نشده است.'));
  }
  for (const job of jobs) {
    const step = job.steps?.find(s => s.conclusion === 'failure' || s.status === 'in_progress');
    const name = job.name.split(' (')[0];
    const line = element('div', runState(job) + ' · ' + name + (step ? ' / ' + step.name : ''));
    progressBox.append(line);
    if (job.steps?.length) {
      const details = element('details', '');
      const steps = job.steps.filter(item => item.conclusion !== 'skipped');
      details.append(element('summary', 'مراحل (' + steps.filter(item => item.status === 'completed').length + '/' + steps.length + ')'));
      for (const item of steps) details.append(element('div', runState(item) + ' · ' + item.name));
      details.open = openSteps.has(job.id);
      details.ontoggle = () => details.open ? openSteps.add(job.id) : openSteps.delete(job.id);
      progressBox.append(details);
    }
    if (job.conclusion === 'failure') progressBox.append(element('p', explainStep(step?.name || name)));
  }
}

async function refreshBuilds() {
  clearTimeout(refreshTimer);
  const current = ++generation;
  const token = getToken();
  let delay = token ? 60000 : 300000;
  try {
    const base = 'actions/workflows/' + workflow;
    const [info, data, saved, artifacts] = await Promise.all([
      github(base, token), github(base + '/runs?per_page=20', token),
      storedBuilds(store => store.getAllKeys()).catch(() => []),
      github('actions/artifacts?per_page=100', token).catch(() => null)
    ]);
    if (current !== generation) return;
    health.textContent = disabledAtDispatch || info.state !== 'active' ? disabledHelp : 'گردش‌کار فعال است. مجوز اجرا هنگام ارسال بررسی می‌شود.';
    const runs = data.workflow_runs;
    const packages = artifacts?.artifacts.filter(item => item.name.startsWith('windows-client-')) || [];
    const otherPackages = packages.filter(item => !item.expired && item.workflow_run && !runs.some(run => run.id === item.workflow_run.id));
    const downloads = byId('recent-packages');
    downloads.replaceChildren();
    for (const item of otherPackages) {
      const row = element('div', '');
      row.className = 'build-row';
      const url = 'https://github.com/' + repository + '/actions/runs/' + item.workflow_run.id;
      row.append(link(url, item.name), element('time', new Date(item.created_at).toLocaleString('fa-IR')),
        link(url + '/artifacts/' + item.id, 'دانلود ZIP ↓'));
      downloads.append(row);
    }
    const selected = runs.find(r => pendingRef && r.display_title.endsWith(pendingRef));
    if (selected) {
      setBuildStatus('ساخت شمارهٔ ' + selected.run_number + ' · ' + runState(selected));
      if (selected.status === 'completed') pendingRef = '';
    }
    const focus = runs.find(r => r.id === inspectedRun) || selected || runs.find(r => r.status !== 'completed') || runs[0];
    if (pendingRef || runs.some(r => r.status !== 'completed')) delay = token ? 15000 : 300000;
    const history = byId('build-history');
    const rows = runs.map(run => {
      const row = element('div', '');
      row.className = 'build-row';
      const ref = run.display_title.match(/rdgen-inputs\/[a-f0-9-]{36}$/)?.[0];
      const version = run.display_title.match(/Generator ([\d.]+|nightly)/)?.[1] || '';
      row.append(link(run.html_url, '#' + run.run_number + ' · ' + version + ' ' + runState(run)),
        element('time', new Date(run.created_at).toLocaleString('fa-IR')));
      const inspect = element('button', 'مراحل');
      inspect.type = 'button';
      inspect.onclick = () => {
        inspectedRun = run.id;

        progressBox.scrollIntoView({block: 'center'});
        refreshBuilds();
      };
      row.append(inspect);
      if (saved.includes(ref)) {
        const rebuild = element('button', 'ساخت مجدد');
        rebuild.type = 'button';
        rebuild.onclick = async () => {
          rebuild.disabled = true;
          try {
            const input = await storedBuilds(store => store.get(ref));
            if (!input) throw new Error('تنظیمات این ساخت حذف شده است.');
            await launch(input, getToken());
          } catch (error) { setBuildStatus(error.message); byId('build-status').scrollIntoView({block:'center'}); }
          finally { rebuild.disabled = false; }
        };
        row.append(rebuild);
      }
      return row;
    });
    history.replaceChildren(...rows);
    if (!runs.length) history.textContent = 'هنوز ساختی ثبت نشده است.';
    if (pendingRef && !selected && !inspectedRun) progressBox.textContent = 'در انتظار ثبت اجرا…';
    else if (focus) await renderSteps(focus, token, current, runs);
    if (current !== generation || !runs.some(r => r.conclusion === 'success')) return;

    runs.forEach((run, i) => {
      if (run.conclusion !== 'success') return;
      const zip = packages.find(a => a.workflow_run?.id === run.id && a.name.startsWith('windows-client-'));
      if (zip && !zip.expired) rows[i].append(link(run.html_url + '/artifacts/' + zip.id, 'دانلود ZIP ↓'));
      else if (zip?.expired || Date.now() - Date.parse(run.updated_at) > 604800000) rows[i].append(element('span', 'منقضی شده'));
      else rows[i].append(link(run.html_url + '#artifacts', 'مشاهدهٔ خروجی'));
    });
  } catch (error) {
    if (current === generation) health.textContent = error.message;
  } finally {
    if (current === generation) refreshTimer = setTimeout(refreshBuilds, delay);
  }
}

byId('forget-builds').onclick = async () => {
  if (!confirm('تنظیمات رمزگذاری‌شدهٔ ساخت مجدد از این مرورگر حذف شود؟')) return;
  try { await storedBuilds(store => store.clear()); refreshBuilds(); }
  catch { setBuildStatus('مرورگر اجازهٔ پاک‌کردن تنظیمات را نداد.'); }
};
byId('refresh-builds').onclick = refreshBuilds;
byId('github-token').addEventListener('change', refreshBuilds);
builderForm.addEventListener('input', renderClient);
builderForm.addEventListener('change', renderClient);
for (const kind of ['icon', 'logo']) {
  new MutationObserver(renderClient).observe(byId(kind + '-preview'), {childList:true, subtree:true, attributes:true});
}
renderClient();
refreshBuilds();
