/*
 * app.js - Dashboard controller
 * Quản lý toàn bộ logic UI cho Dashboard: tabs, bảng, sync, download, xử lý văn bản
 */

const api = window.api;

let currentTab = 'incoming';
let currentPage = 1;
let searchTimeout = null;
let selectedDoc = null;

// ===========================
// INIT
// ===========================
async function init() {
    await loadStats();
    await loadDocuments();
    setupEventListeners();
    listenToSync();
    listenToDownload();
}

function setupEventListeners() {
    // Search
    const searchInput = document.getElementById('search-input');
    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            currentPage = 1;
            loadDocuments();
        }, 400);
    });

    // Status filter
    document.getElementById('status-filter').addEventListener('change', () => {
        currentPage = 1;
        loadDocuments();
    });
}

function listenToSync() {
    api.sync.onUpdate((data) => {
        if (data.type === 'sync:start') {
            setSyncState('syncing');
            return;
        }
        if (data.type === 'sync:update') {
            const result = data.data;
            setSyncState(result.success ? 'connected' : 'error');
            if (result.success) {
                if (result.newCount > 0) {
                    showToast(`Đồng bộ xong: ${result.newCount} văn bản mới`, 'success');
                }
                const now = new Date();
                document.getElementById('sync-time').textContent = `Sync: ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
                loadStats();
                loadDocuments();
            } else if (result.error) {
                showToast('Lỗi đồng bộ: ' + result.error, 'error');
            }
        }
    });
}

function listenToDownload() {
    api.download.onProgress((data) => {
        const panel = document.getElementById('download-panel');
        panel.classList.add('visible');
        updateDownloadUI(data);
        if (data.status === 'completed') {
            showToast(`Tải xong: ${data.filename}`, 'success');
            setTimeout(() => checkHideDownloadPanel(), 3000);
        } else if (data.status === 'failed') {
            showToast(`Tải thất bại: ${data.filename}`, 'error');
        }
    });
}

function checkHideDownloadPanel() {
    const list = document.getElementById('download-list');
    const allDone = !list.querySelector('.progress-fill[style*="width:"]') ||
        Array.from(list.querySelectorAll('.dl-item')).every(el =>
            el.querySelector('.text-success') || el.querySelector('.text-danger')
        );
    if (allDone) {
        document.getElementById('download-panel').classList.remove('visible');
    }
}

function updateDownloadUI(data) {
    const list = document.getElementById('download-list');
    let item = list.querySelector(`[data-dlid="${data.downloadId}"]`);
    if (!item) {
        item = document.createElement('div');
        item.className = 'dl-item';
        item.setAttribute('data-dlid', data.downloadId);
        list.appendChild(item);
    }

    if (data.status === 'completed') {
        item.innerHTML = `
      <div class="dl-filename text-success">✓ ${data.filename}</div>
    `;
    } else if (data.status === 'failed') {
        item.innerHTML = `
      <div class="dl-filename text-danger">✗ ${data.filename}</div>
    `;
    } else {
        item.innerHTML = `
      <div class="dl-filename">${data.filename}</div>
      <div class="flex-between text-sm text-muted mb-8">
        <span>${data.percent}%</span>
        <span>${formatBytes(data.received)} / ${formatBytes(data.total)}</span>
      </div>
      <div class="progress-bar"><div class="progress-fill" style="width:${data.percent}%"></div></div>
    `;
    }
}

// ===========================
// TABS
// ===========================
function switchTab(tab) {
    currentTab = tab;
    currentPage = 1;

    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(`nav-${tab}`).classList.add('active');

    // Update section title & col header
    const titles = {
        incoming: { title: 'Văn bản đến', col: 'Nơi gửi' },
        outgoing: { title: 'Văn bản đi', col: 'Nơi nhận' }
    };
    document.getElementById('section-title').innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      ${tab === 'incoming'
            ? '<path d="M12 5v14M5 12l7 7 7-7"/>'
            : '<path d="M12 19V5M5 12l7-7 7 7"/>'}
    </svg>
    ${titles[tab].title}
  `;
    document.getElementById('col-sender').textContent = titles[tab].col;

    loadDocuments();
}

// ===========================
// DOCUMENTS
// ===========================
async function loadDocuments() {
    const search = document.getElementById('search-input').value;
    const status = document.getElementById('status-filter').value;
    const tbody = document.getElementById('doc-tbody');

    tbody.innerHTML = `
    <tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">
      <div style="display:flex;flex-direction:column;align-items:center;gap:10px;">
        <div class="spinner"></div><span>Đang tải...</span>
      </div>
    </td></tr>`;

    const result = currentTab === 'incoming'
        ? await api.docs.getIncoming({ page: currentPage, search, status })
        : await api.docs.getOutgoing({ page: currentPage, search, status });

    renderDocTable(result.data || []);
    renderPagination(result.total || 0, result.page || 1, result.pageSize || 20);
}

function renderDocTable(docs) {
    const tbody = document.getElementById('doc-tbody');
    if (!docs || docs.length === 0) {
        tbody.innerHTML = `
      <tr><td colspan="7">
        <div class="empty-state">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
          </svg>
          <p>Không có văn bản nào</p>
          <button class="btn btn-ghost btn-sm" onclick="doSync()">Đồng bộ ngay</button>
        </div>
      </td></tr>`;
        return;
    }

    const pageSize = 20;
    const offset = (currentPage - 1) * pageSize;

    tbody.innerHTML = docs.map((doc, idx) => `
    <tr class="${doc.is_new ? 'new-doc' : ''}" onclick="openDocument('${escapeAttr(doc.doc_id)}', '${escapeAttr(doc.doc_url || '')}')">
      <td class="text-muted">${offset + idx + 1}</td>
      <td>
        <span style="font-family:monospace;font-size:0.82rem;">${escapeHtml(doc.doc_number || '—')}</span>
        ${doc.is_new ? '<span class="badge badge-blue" style="margin-left:4px;font-size:0.65rem;">MỚI</span>' : ''}
      </td>
      <td class="text-muted">${formatDate(doc.issue_date || doc.received_date)}</td>
      <td class="doc-title" title="${escapeAttr(doc.title || doc.summary || '')}">${escapeHtml(doc.title || doc.summary || '(Không có trích yếu)')}</td>
      <td class="text-muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(currentTab === 'incoming' ? (doc.sender || '—') : (doc.receiver || '—'))}</td>
      <td>
        <span class="badge ${getStatusBadge(doc.status_text || doc.status)}">${escapeHtml(doc.status_text || doc.status || 'N/A')}</span>
      </td>
      <td onclick="event.stopPropagation()">
        <div class="action-btns">
          <button class="action-btn view" title="Xem chi tiết" onclick="openDocument('${escapeAttr(doc.doc_id)}', '${escapeAttr(doc.doc_url || '')}')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
            </svg>
          </button>
          <button class="action-btn download" title="Tải file đính kèm" onclick="downloadDoc('${escapeAttr(doc.doc_id)}', '${escapeAttr(doc.attachment_url || doc.doc_url || '')}', '${escapeAttr(doc.doc_number || 'vanban')}')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
          </button>
          <button class="action-btn process" title="Xử lý văn bản" onclick="openProcessModal('${escapeAttr(doc.doc_id)}', '${escapeAttr(doc.doc_url || '')}', '${escapeAttr(doc.title || '')}')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>
            </svg>
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

function renderPagination(total, page, pageSize) {
    const totalPages = Math.ceil(total / pageSize);
    const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
    const to = Math.min(page * pageSize, total);

    document.getElementById('page-info').textContent = total > 0
        ? `Hiển thị ${from}–${to} / ${total} văn bản`
        : 'Không có dữ liệu';

    const controls = document.getElementById('pagination-controls');
    if (totalPages <= 1) { controls.innerHTML = ''; return; }

    let html = `
    <button class="page-btn" onclick="changePage(${page - 1})" ${page <= 1 ? 'disabled' : ''}>‹</button>
  `;

    // Show up to 5 pages
    const start = Math.max(1, page - 2);
    const end = Math.min(totalPages, start + 4);
    for (let i = start; i <= end; i++) {
        html += `<button class="page-btn ${i === page ? 'active' : ''}" onclick="changePage(${i})">${i}</button>`;
    }

    html += `<button class="page-btn" onclick="changePage(${page + 1})" ${page >= totalPages ? 'disabled' : ''}>›</button>`;
    controls.innerHTML = html;
}

function changePage(page) {
    if (page < 1) return;
    currentPage = page;
    loadDocuments();
}

// ===========================
// STATS
// ===========================
async function loadStats() {
    const stats = await api.docs.getStats();
    document.getElementById('stat-incoming-total').textContent = stats.incoming.total;
    document.getElementById('stat-incoming-new').textContent = stats.incoming.newCount;
    document.getElementById('stat-outgoing-total').textContent = stats.outgoing.total;
    document.getElementById('stat-outgoing-new').textContent = stats.outgoing.newCount;

    // Badges
    const badgeIn = document.getElementById('badge-incoming');
    const badgeOut = document.getElementById('badge-outgoing');

    if (stats.incoming.newCount > 0) {
        badgeIn.textContent = stats.incoming.newCount;
        badgeIn.classList.remove('hidden');
    } else badgeIn.classList.add('hidden');

    if (stats.outgoing.newCount > 0) {
        badgeOut.textContent = stats.outgoing.newCount;
        badgeOut.classList.remove('hidden');
    } else badgeOut.classList.add('hidden');
}

// ===========================
// DOCUMENT ACTIONS
// ===========================
async function openDocument(docId, url) {
    if (!url) {
        showToast('Văn bản này không có URL để mở', 'warning');
        return;
    }
    const toolbar = document.getElementById('webview-toolbar');
    const urlEl = document.getElementById('webview-url');
    urlEl.textContent = url;
    toolbar.classList.add('visible');

    document.getElementById('main-panel').style.display = 'none';
    await api.docs.openDetail({ docId, url });
}

async function closeWebView() {
    document.getElementById('webview-toolbar').classList.remove('visible');
    document.getElementById('main-panel').style.display = 'flex';
    await api.webview.hide();
}

function openQLVB() {
    openDocument(null, 'https://qlvb.tuyenquang.gov.vn/qlvbdh/main');
}

async function downloadDoc(docId, url, docNumber) {
    if (!url) {
        showToast('Không có file đính kèm để tải', 'warning');
        return;
    }
    showToast(`Đang tải văn bản ${docNumber}...`, 'info');
    await api.download.file({ docId, url, filename: `${docNumber}.pdf` });
}

async function openDownloadFolder() {
    await api.download.openFolder();
}

// ===========================
// PROCESS MODAL
// ===========================
function openProcessModal(docId, url, title) {
    selectedDoc = { docId, url };
    document.getElementById('process-doc-title').textContent = title || `ID: ${docId}`;
    document.getElementById('process-action').value = '';
    document.getElementById('process-note').value = '';
    document.getElementById('process-modal-overlay').classList.add('active');
}

function closeProcessModal() {
    document.getElementById('process-modal-overlay').classList.remove('active');
    selectedDoc = null;
}

async function confirmProcess() {
    if (!selectedDoc) return;
    const action = document.getElementById('process-action').value;
    const note = document.getElementById('process-note').value;

    if (!action) {
        showToast('Vui lòng chọn hành động', 'warning');
        return;
    }

    const btn = document.getElementById('process-confirm-btn');
    btn.disabled = true;
    btn.innerHTML = '<div class="spinner" style="width:14px;height:14px;border-width:2px;"></div> Đang xử lý...';

    // Mở webview để thực hiện
    openDocument(selectedDoc.docId, selectedDoc.url);
    closeProcessModal();

    const result = await api.docs.process({
        docId: selectedDoc.docId,
        url: selectedDoc.url,
        action,
        note
    });

    btn.disabled = false;
    btn.innerHTML = 'Thực hiện';

    if (result.success) {
        showToast(result.message || 'Xử lý thành công', 'success');
        // Sync lại sau khi xử lý
        setTimeout(() => doSync(), 2000);
    } else {
        showToast(result.error || 'Xử lý thất bại', 'error');
    }
}

async function syncAfterProcess() {
    await closeWebView();
    await doSync();
}

// ===========================
// SYNC
// ===========================
let syncing = false;
async function doSync() {
    if (syncing) return;
    syncing = true;
    const btn = document.getElementById('sync-btn');
    btn.disabled = true;
    btn.innerHTML = '<div class="spinner" style="width:13px;height:13px;border-width:2px;"></div> Đang sync...';
    setSyncState('syncing');

    const result = await api.sync.now();

    syncing = false;
    btn.disabled = false;
    btn.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
    </svg>
    Đồng bộ`;

    if (result.success) {
        setSyncState('connected');
        if (result.newCount > 0) {
            showToast(`Đồng bộ xong: ${result.newCount} văn bản mới`, 'success');
        } else {
            showToast('Đồng bộ thành công, không có văn bản mới', 'info');
        }
        await loadStats();
        await loadDocuments();
    } else {
        setSyncState('error');
        showToast('Đồng bộ thất bại: ' + (result.error || 'Lỗi không xác định'), 'error');
    }
}

function setSyncState(state) {
    const dot = document.getElementById('sync-dot');
    dot.className = 'status-dot ' + state;
}

// ===========================
// LOGOUT
// ===========================
async function doLogout() {
    if (!confirm('Bạn có chắc muốn đăng xuất?')) return;
    api.sync.offUpdate();
    api.download.offProgress();
    await api.auth.logout();
}

// ===========================
// HELPERS
// ===========================
function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escapeAttr(str) {
    if (!str) return '';
    return str.replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

function formatDate(dateStr) {
    if (!dateStr) return '—';
    try {
        const d = new Date(dateStr);
        if (isNaN(d)) return dateStr;
        return `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}/${d.getFullYear()}`;
    } catch { return dateStr; }
}

function formatBytes(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function getStatusBadge(status) {
    if (!status) return 'badge-gray';
    const s = status.toLowerCase();
    if (s.includes('đã xử lý') || s.includes('hoàn thành') || s.includes('đã duyệt')) return 'badge-green';
    if (s.includes('đang xử lý') || s.includes('chờ duyệt')) return 'badge-yellow';
    if (s.includes('chưa xử lý') || s.includes('mới')) return 'badge-blue';
    if (s.includes('trả lại') || s.includes('từ chối')) return 'badge-red';
    return 'badge-gray';
}

// ===========================
// TOAST
// ===========================
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = {
        success: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>',
        error: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f87171" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
        info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
        warning: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
    };

    toast.innerHTML = `${icons[type] || ''}<span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s ease reverse';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// ===========================
// START
// ===========================
document.addEventListener('DOMContentLoaded', init);
