from flask import Flask, request, jsonify, session
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
import datetime

app = Flask(__name__)
# 启用CORS，并允许携带凭证（cookies, session）
CORS(app, supports_credentials=True, origins=["http://127.0.0.1:5500"])
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///blog.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['SECRET_KEY'] = 'dev'  # 务必在生产环境中更改！

db = SQLAlchemy(app)

# ---------- 数据模型（保持不变）----------
class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    password_hash = db.Column(db.String(200), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.datetime.utcnow)

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)

    def to_dict(self):
        return {'id': self.id, 'username': self.username, 'created_at': self.created_at.isoformat()}

class Article(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(100), nullable=False)
    content = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.datetime.utcnow)
    author_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    author = db.relationship('User', backref=db.backref('articles', lazy=True))

    def to_dict(self):
        return {
            'id': self.id,
            'title': self.title,
            'content': self.content,
            'created_at': self.created_at.isoformat(),
            'author_id': self.author_id,
            'author_name': self.author.username if self.author else None
        }

# ---------- 辅助函数 ----------
def is_logged_in():
    return 'user_id' in session

def get_current_user():
    if is_logged_in():
        return User.query.get(session['user_id'])
    return None

def require_login():
    if not is_logged_in():
        return jsonify({'success': False, 'message': '请先登录'}), 401
    return None

def check_article_ownership(article):
    current_user = get_current_user()
    if not current_user or article.author_id != current_user.id:
        return jsonify({'success': False, 'message': '无权限操作此文章'}), 403
    return None

# ---------- API 路由 ----------
# 用户注册
@app.route('/api/register', methods=['POST'])
def register():
    try:
        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'message': '请求数据格式错误'}), 400
            
        username = data.get('username')
        password = data.get('password')
        
        if not username or not password:
            return jsonify({'success': False, 'message': '用户名和密码不能为空'}), 400

        existing_user = User.query.filter_by(username=username).first()
        if existing_user:
            return jsonify({'success': False, 'message': '用户名已存在'}), 400

        new_user = User(username=username)
        new_user.set_password(password)
        db.session.add(new_user)
        db.session.commit()

        return jsonify({'success': True, 'message': '注册成功'}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'注册失败: {str(e)}'}), 500

# 用户登录
@app.route('/api/login', methods=['POST'])
def login():
    try:
        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'message': '请求数据格式错误'}), 400
            
        username = data.get('username')
        password = data.get('password')
        
        if not username or not password:
            return jsonify({'success': False, 'message': '用户名和密码不能为空'}), 400

        user = User.query.filter_by(username=username).first()
        if user and user.check_password(password):
            session['user_id'] = user.id
            session['username'] = user.username
            return jsonify({'success': True, 'user': user.to_dict()})
        else:
            return jsonify({'success': False, 'message': '用户名或密码错误'}), 401
    except Exception as e:
        return jsonify({'success': False, 'message': f'登录失败: {str(e)}'}), 500

# 用户登出
@app.route('/api/logout', methods=['POST'])
def logout():
    try:
        session.clear()
        return jsonify({'success': True, 'message': '已登出'})
    except Exception as e:
        return jsonify({'success': False, 'message': f'登出失败: {str(e)}'}), 500

# 获取当前用户信息
@app.route('/api/current_user')
def current_user():
    try:
        if is_logged_in():
            user = User.query.get(session['user_id'])
            return jsonify({'success': True, 'user': user.to_dict()})
        return jsonify({'success': False, 'user': None})
    except Exception as e:
        return jsonify({'success': False, 'message': f'获取用户信息失败: {str(e)}'}), 500

# 获取文章列表
@app.route('/api/articles')
def list_articles():
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', 10, type=int)
        
        pagination = Article.query.order_by(Article.created_at.desc()).paginate(
            page=page, per_page=per_page, error_out=False
        )
        
        return jsonify({
            'success': True,
            'articles': [a.to_dict() for a in pagination.items],
            'pagination': {
                'page': page,
                'pages': pagination.pages,
                'per_page': per_page,
                'total': pagination.total
            }
        })
    except Exception as e:
        return jsonify({'success': False, 'message': f'获取文章列表失败: {str(e)}'}), 500

# 获取单篇文章
@app.route('/api/articles/<int:article_id>')
def get_article(article_id):
    try:
        article = Article.query.get_or_404(article_id)
        return jsonify({'success': True, 'article': article.to_dict()})
    except Exception as e:
        return jsonify({'success': False, 'message': f'获取文章失败: {str(e)}'}), 500

# 创建新文章
@app.route('/api/articles', methods=['POST'])
def create_article():
    try:
        login_check = require_login()
        if login_check:
            return login_check

        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'message': '请求数据格式错误'}), 400
            
        title = data.get('title')
        content = data.get('content')
        
        if not title or not content:
            return jsonify({'success': False, 'message': '标题和内容不能为空'}), 400

        article = Article(
            title=title,
            content=content,
            author_id=session['user_id']
        )
        db.session.add(article)
        db.session.commit()
        return jsonify({'success': True, 'article': article.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'创建文章失败: {str(e)}'}), 500

# 更新文章
@app.route('/api/articles/<int:article_id>', methods=['PUT'])
def update_article(article_id):
    try:
        login_check = require_login()
        if login_check:
            return login_check

        article = Article.query.get_or_404(article_id)
        ownership_check = check_article_ownership(article)
        if ownership_check:
            return ownership_check

        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'message': '请求数据格式错误'}), 400

        title = data.get('title')
        content = data.get('content')
        
        if title is not None:
            article.title = title
        if content is not None:
            article.content = content
            
        db.session.commit()
        return jsonify({'success': True, 'article': article.to_dict()})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'更新文章失败: {str(e)}'}), 500

# 删除文章
@app.route('/api/articles/<int:article_id>', methods=['DELETE'])
def delete_article(article_id):
    try:
        login_check = require_login()
        if login_check:
            return login_check

        article = Article.query.get_or_404(article_id)
        ownership_check = check_article_ownership(article)
        if ownership_check:
            return ownership_check

        db.session.delete(article)
        db.session.commit()
        return jsonify({'success': True, 'message': '文章已删除'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'删除文章失败: {str(e)}'}), 500

# ---------- 初始化 ----------
with app.app_context():
    db.create_all()

if __name__ == '__main__':
    app.run(debug=True)