// ========== 全局变量与配置 ==========
const API_BASE = 'http://127.0.0.1:5000/api';
let currentUser = null;

// ========== DOM 工具函数 ==========
function $(selector) { return document.querySelector(selector); }
function $$(selector) { return document.querySelectorAll(selector); }
function showPage(pageId) {
    $$('#page-content > div').forEach(div => div.classList.add('hidden'));
    $(`#${pageId}`).classList.remove('hidden');
    updateUI();
}
function showMessage(text, type = 'success') {
    const msgEl = $('#message');
    msgEl.textContent = text;
    msgEl.className = `message ${type}`;
    msgEl.classList.remove('hidden');
    setTimeout(() => msgEl.classList.add('hidden'), 3000);
}

// ========== API 调用函数 ==========
async function apiFetch(endpoint, options = {}) {
    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...options.headers
        },
        credentials: 'include' // 重要：发送会话Cookie
    });
    const data = await response.json();
    if (!response.ok && !data.success) {
        throw new Error(data.message || `API错误: ${response.status}`);
    }
    return data;
}

// ========== 用户相关函数 ==========
async function loadCurrentUser() {
    try {
        const data = await apiFetch('/current_user');
        currentUser = data.user;
        return currentUser;
    } catch (error) {
        currentUser = null;
        return null;
    }
}
async function login(username, password) {
    const data = await apiFetch('/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
    });
    currentUser = data.user;
    showMessage(`欢迎回来，${currentUser.username}！`);
    showPage('home-page');
    await updateUI();
    await loadArticles();
}
async function logout() {
    await apiFetch('/logout', { method: 'POST' });
    currentUser = null;
    showMessage('已成功登出');
    showPage('home-page');
    await updateUI();
    await loadArticles();
}
async function register(username, password) {
    await apiFetch('/register', {
        method: 'POST',
        body: JSON.stringify({ username, password })
    });
    showMessage('注册成功，请登录');
    showPage('login-page');
}

// ========== 文章相关函数 ==========
async function loadArticles() {
    const data = await apiFetch('/articles');
    const container = $('#articles-container');
    container.innerHTML = '';
    if (data.articles.length === 0) {
        container.innerHTML = '<div class="card"><p>还没有文章，赶紧写一篇吧！</p></div>';
        return;
    }
    data.articles.forEach(article => {
        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = `
            <h3>${article.title}</h3>
            <div class="meta">
                <span>作者：${article.author_name || '未知'}</span>
                <span>${new Date(article.created_at).toLocaleString()}</span>
            </div>
            <p>${article.content.substring(0, 150)}${article.content.length > 150 ? '...' : ''}</p>
            <div class="actions">
                <button class="btn btn-outline" onclick="viewArticle(${article.id})">
                    <i class="fas fa-eye"></i> 阅读全文
                </button>
                ${currentUser ? `
                    <button class="btn btn-outline" onclick="editArticle(${article.id})">
                        <i class="fas fa-edit"></i> 编辑
                    </button>
                    <button class="btn btn-outline" onclick="deleteArticle(${article.id})">
                        <i class="fas fa-trash"></i> 删除
                    </button>
                ` : ''}
            </div>
        `;
        container.appendChild(card);
    });
    $('#article-count').textContent = data.articles.length;
}
async function viewArticle(id) {
    const data = await apiFetch(`/articles/${id}`);
    const article = data.article;
    const content = $('#detail-content');
    content.innerHTML = `
        <h2>${article.title}</h2>
        <div class="meta" style="margin: 1rem 0;">
            <span>作者：${article.author_name}</span> | 
            <span>发布于：${new Date(article.created_at).toLocaleString()}</span>
        </div>
        <div style="white-space: pre-line; line-height: 1.8; font-size: 1.1rem; margin: 2rem 0;">
            ${article.content}
        </div>
        <div style="margin-top: 2rem;">
            <button class="btn btn-outline" onclick="showPage('home-page')">
                <i class="fas fa-arrow-left"></i> 返回列表
            </button>
            ${currentUser ? `
                <button class="btn btn-primary" onclick="editArticle(${article.id})">
                    <i class="fas fa-edit"></i> 编辑
                </button>
                <button class="btn btn-danger" onclick="deleteArticle(${article.id})">
                    <i class="fas fa-trash"></i> 删除
                </button>
            ` : ''}
        </div>
    `;
    showPage('detail-page');
}
async function editArticle(id) {
    if (!currentUser) return showMessage('请先登录', 'error');
    if (id) {
        // 编辑现有文章
        const data = await apiFetch(`/articles/${id}`);
        $('#editor-title').innerHTML = '<i class="fas fa-edit"></i> 编辑文章';
        $('#edit-article-id').value = data.article.id;
        $('#edit-title').value = data.article.title;
        $('#edit-content').value = data.article.content;
        $('#editor-submit-btn').textContent = '更新';
    } else {
        // 创建新文章
        $('#editor-title').innerHTML = '<i class="fas fa-edit"></i> 撰写新文章';
        $('#edit-article-id').value = '';
        $('#edit-title').value = '';
        $('#edit-content').value = '';
        $('#editor-submit-btn').textContent = '发布';
    }
    showPage('editor-page');
}
async function saveArticle() {
    const id = $('#edit-article-id').value;
    const article = {
        title: $('#edit-title').value,
        content: $('#edit-content').value
    };
    try {
        if (id) {
            // 更新
            await apiFetch(`/articles/${id}`, {
                method: 'PUT',
                body: JSON.stringify(article)
            });
            showMessage('文章更新成功！');
        } else {
            // 创建
            await apiFetch('/articles', {
                method: 'POST',
                body: JSON.stringify(article)
            });
            showMessage('文章发布成功！');
        }
        showPage('home-page');
        await loadArticles();
    } catch (error) {
        showMessage(error.message, 'error');
    }
}
async function deleteArticle(id) {
    if (!confirm('确定要删除这篇文章吗？')) return;
    try {
        await apiFetch(`/articles/${id}`, { method: 'DELETE' });
        showMessage('文章已删除');
        await loadArticles();
        if ($('#detail-page').classList.contains('hidden') === false) {
            showPage('home-page');
        }
    } catch (error) {
        showMessage(error.message, 'error');
    }
}
function showEditor() {
    if (!currentUser) {
        showMessage('请先登录以发布文章', 'error');
        return showPage('login-page');
    }
    editArticle(); // 不传ID表示创建新文章
}

// ========== UI 更新函数 ==========
async function updateUI() {
    const nav = $('#nav');
    const fab = $('#fab');
    const userNameEl = $('#current-user-name');
    if (currentUser) {
        nav.innerHTML = `
            <span class="user-info">你好，<strong>${currentUser.username}</strong></span>
            <button class="btn btn-outline" onclick="showPage('home-page')">
                <i class="fas fa-home"></i> 首页
            </button>
            <button class="btn btn-primary" onclick="showEditor()">
                <i class="fas fa-pen"></i> 写文章
            </button>
            <button class="btn" onclick="logout()">
                <i class="fas fa-sign-out-alt"></i> 登出
            </button>
        `;
        fab.classList.remove('hidden');
        userNameEl.textContent = currentUser.username;
    } else {
        nav.innerHTML = `
            <button class="btn btn-outline" onclick="showPage('home-page')">
                <i class="fas fa-home"></i> 首页
            </button>
            <button class="btn btn-outline" onclick="showPage('login-page')">
                <i class="fas fa-sign-in-alt"></i> 登录
            </button>
            <button class="btn btn-primary" onclick="showPage('register-page')">
                <i class="fas fa-user-plus"></i> 注册
            </button>
        `;
        fab.classList.add('hidden');
        userNameEl.textContent = '未登录';
    }
}

// ========== 表单事件绑定 ==========
$('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = $('#login-username').value;
    const password = $('#login-password').value;
    try {
        await login(username, password);
    } catch (error) {
        showMessage(error.message, 'error');
    }
});
$('#register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = $('#register-username').value;
    const password = $('#register-password').value;
    try {
        await register(username, password);
    } catch (error) {
        showMessage(error.message, 'error');
    }
});
$('#editor-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveArticle();
});

// ========== 应用初始化 ==========
async function initApp() {
    // 隐藏加载动画，显示首页
    $('#loading').classList.add('hidden');
    $('#home-page').classList.remove('hidden');
    // 加载当前用户
    await loadCurrentUser();
    await updateUI();
    // 加载文章列表
    await loadArticles();
}

// 页面加载完成后启动应用
window.addEventListener('DOMContentLoaded', initApp);