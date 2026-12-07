const express = require('express');
const session = require('express-session');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./src/database');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-development-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax' }
}));
app.use(express.static(path.join(__dirname, 'public')));

function auth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Please log in first.' });
  next();
}

app.post('/api/register', (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password || password.length < 6) {
    return res.status(400).json({ error: 'Enter username, email and a password of at least 6 characters.' });
  }
  try {
    const hash = bcrypt.hashSync(password, 10);
    const result = db.prepare('INSERT INTO users (username,email,password_hash) VALUES (?,?,?)')
      .run(username.trim(), email.trim().toLowerCase(), hash);
    req.session.userId = result.lastInsertRowid;
    res.json({ message: 'Account created.', user: { id: result.lastInsertRowid, username: username.trim() } });
  } catch (e) {
    res.status(400).json({ error: 'Username or email is already in use.' });
  }
});

app.post('/api/login', (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get((req.body.email || '').trim().toLowerCase());
  if (!user || !bcrypt.compareSync(req.body.password || '', user.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  req.session.userId = user.id;
  res.json({ message: 'Logged in.', user: { id: user.id, username: user.username } });
});

app.post('/api/logout', auth, (req, res) => {
  req.session.destroy(() => res.json({ message: 'Logged out.' }));
});

app.get('/api/me', auth, (req, res) => {
  const user = db.prepare('SELECT id,username,email,bio FROM users WHERE id=?').get(req.session.userId);
  res.json({ user });
});

app.put('/api/profile', auth, (req, res) => {
  const bio = String(req.body.bio || '').slice(0, 160);
  db.prepare('UPDATE users SET bio=? WHERE id=?').run(bio, req.session.userId);
  res.json({ message: 'Profile updated.' });
});

app.get('/api/users', auth, (req, res) => {
  const users = db.prepare(`SELECT u.id,u.username,u.bio,
    EXISTS(SELECT 1 FROM follows f WHERE f.following_id=u.id AND f.follower_id=?) AS is_following
    FROM users u WHERE u.id != ? ORDER BY u.username`).all(req.session.userId, req.session.userId);
  res.json({ users });
});

app.post('/api/follow/:id', auth, (req, res) => {
  const target = Number(req.params.id);
  if (target === req.session.userId) return res.status(400).json({ error: 'You cannot follow yourself.' });
  try {
    db.prepare('INSERT INTO follows (follower_id,following_id) VALUES (?,?)').run(req.session.userId, target);
    res.json({ message: 'User followed.' });
  } catch (e) {
    db.prepare('DELETE FROM follows WHERE follower_id=? AND following_id=?').run(req.session.userId, target);
    res.json({ message: 'User unfollowed.' });
  }
});

app.post('/api/posts', auth, (req, res) => {
  const content = String(req.body.content || '').trim();
  if (!content || content.length > 500) return res.status(400).json({ error: 'Post must contain 1–500 characters.' });
  const result = db.prepare('INSERT INTO posts (user_id,content) VALUES (?,?)').run(req.session.userId, content);
  res.json({ message: 'Post published.', postId: result.lastInsertRowid });
});

app.get('/api/feed', auth, (req, res) => {
  const posts = db.prepare(`SELECT p.id,p.content,p.created_at,u.id AS user_id,u.username,
    (SELECT COUNT(*) FROM likes l WHERE l.post_id=p.id) AS like_count,
    EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=?) AS liked,
    (SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id) AS comment_count
    FROM posts p JOIN users u ON u.id=p.user_id
    WHERE p.user_id=? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id=?)
    ORDER BY p.created_at DESC`).all(req.session.userId, req.session.userId, req.session.userId);
  res.json({ posts });
});

app.post('/api/posts/:id/like', auth, (req, res) => {
  const postId = Number(req.params.id);
  const existing = db.prepare('SELECT 1 FROM likes WHERE post_id=? AND user_id=?').get(postId, req.session.userId);
  if (existing) {
    db.prepare('DELETE FROM likes WHERE post_id=? AND user_id=?').run(postId, req.session.userId);
    return res.json({ liked: false });
  }
  try { db.prepare('INSERT INTO likes (post_id,user_id) VALUES (?,?)').run(postId, req.session.userId); }
  catch (e) { return res.status(404).json({ error: 'Post not found.' }); }
  res.json({ liked: true });
});

app.get('/api/posts/:id/comments', auth, (req, res) => {
  const comments = db.prepare(`SELECT c.id,c.content,c.created_at,u.username FROM comments c
    JOIN users u ON u.id=c.user_id WHERE c.post_id=? ORDER BY c.created_at`).all(Number(req.params.id));
  res.json({ comments });
});

app.post('/api/posts/:id/comments', auth, (req, res) => {
  const content = String(req.body.content || '').trim();
  if (!content || content.length > 250) return res.status(400).json({ error: 'Comment must contain 1–250 characters.' });
  try {
    db.prepare('INSERT INTO comments (post_id,user_id,content) VALUES (?,?,?)')
      .run(Number(req.params.id), req.session.userId, content);
    res.json({ message: 'Comment added.' });
  } catch (e) { res.status(404).json({ error: 'Post not found.' }); }
});

app.delete('/api/posts/:id', auth, (req, res) => {
  const result = db.prepare('DELETE FROM posts WHERE id=? AND user_id=?').run(Number(req.params.id), req.session.userId);
  if (!result.changes) return res.status(404).json({ error: 'Post not found or not yours.' });
  res.json({ message: 'Post deleted.' });
});

app.listen(PORT, () => console.log(`Social Media Platform running at http://localhost:${PORT}`));
