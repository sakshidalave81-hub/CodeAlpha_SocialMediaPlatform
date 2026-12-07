let mode = 'login';
const $ = id => document.getElementById(id);
const request = async (url, options={}) => {
  const res = await fetch(url, {headers:{'Content-Type':'application/json'}, ...options});
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
};
document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => {
  mode = btn.dataset.mode;
  document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b===btn));
  $('username').classList.toggle('hidden',mode==='login');
  $('authSubmit').textContent = mode==='login'?'Login':'Create account';
  $('authMessage').textContent='';
}));
$('authForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    const body = {email:$('email').value,password:$('password').value,username:$('username').value};
    await request('/api/'+mode,{method:'POST',body:JSON.stringify(body)});
    await showApp();
  } catch(err){$('authMessage').textContent=err.message;}
});
$('logoutBtn').onclick = async()=>{await request('/api/logout',{method:'POST'});location.reload();};
async function showApp(){
  const {user}=await request('/api/me');
  $('authPanel').classList.add('hidden');$('appPanel').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');
  $('navUser').textContent='Hello, '+user.username;$('profileName').textContent='@'+user.username;$('bio').value=user.bio||'';
  await loadUsers();await loadFeed();
}
async function loadUsers(){
  const {users}=await request('/api/users');
  $('usersList').innerHTML=users.length?users.map(u=>`<div class="user"><span><b>@${escapeHtml(u.username)}</b><br><small>${escapeHtml(u.bio||'New here')}</small></span><button data-id="${u.id}">${u.is_following?'Unfollow':'Follow'}</button></div>`).join(''):'<p class="muted">No other users yet. Register another account to test follows.</p>';
  $('usersList').querySelectorAll('button').forEach(b=>b.onclick=async()=>{await request('/api/follow/'+b.dataset.id,{method:'POST'});loadUsers();loadFeed();});
}
$('saveBio').onclick=async()=>{try{await request('/api/profile',{method:'PUT',body:JSON.stringify({bio:$('bio').value})});$('profileMessage').textContent='Bio saved.';}catch(e){$('profileMessage').textContent=e.message;}};
$('publishBtn').onclick=async()=>{try{await request('/api/posts',{method:'POST',body:JSON.stringify({content:$('postContent').value})});$('postContent').value='';$('postMessage').textContent='Post published!';loadFeed();}catch(e){$('postMessage').textContent=e.message;}};
async function loadFeed(){
  const {posts}=await request('/api/feed');
  $('feedList').innerHTML=posts.length?posts.map(p=>`<article class="card post"><div class="postHead"><strong>@${escapeHtml(p.username)}</strong><small>${escapeHtml(p.created_at)}</small></div><p class="postText">${escapeHtml(p.content)}</p><div class="actions"><button data-like="${p.id}">${p.liked?'♥ Liked':'♡ Like'} · ${p.like_count}</button><button data-comments="${p.id}">Comments · ${p.comment_count}</button>${p.user_id===currentUserId?`<button data-delete="${p.id}">Delete</button>`:''}</div><div id="comments-${p.id}"></div><div class="commentBox"><input id="comment-input-${p.id}" maxlength="250" placeholder="Write a comment..."><button class="secondary" data-addcomment="${p.id}">Send</button></div></article>`).join(''):'<div class="card muted">No posts in your feed yet. Publish a post or follow someone!</div>';
  $('feedList').querySelectorAll('[data-like]').forEach(b=>b.onclick=async()=>{await request('/api/posts/'+b.dataset.like+'/like',{method:'POST'});loadFeed();});
  $('feedList').querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(confirm('Delete this post?')){await request('/api/posts/'+b.dataset.delete,{method:'DELETE'});loadFeed();}});
  $('feedList').querySelectorAll('[data-comments]').forEach(b=>b.onclick=()=>loadComments(b.dataset.comments));
  $('feedList').querySelectorAll('[data-addcomment]').forEach(b=>b.onclick=async()=>{const id=b.dataset.addcomment;try{await request('/api/posts/'+id+'/comments',{method:'POST',body:JSON.stringify({content:$('comment-input-'+id).value})});loadFeed();loadComments(id);}catch(e){alert(e.message);}});
}
let currentUserId=null;
async function loadComments(id){const {comments}=await request('/api/posts/'+id+'/comments');$('comments-'+id).innerHTML=comments.map(c=>`<div class="comment"><b>@${escapeHtml(c.username)}</b> ${escapeHtml(c.content)}</div>`).join('')||'<small class="muted">No comments yet.</small>';}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
(async()=>{try{const {user}=await request('/api/me');currentUserId=user.id;await showApp();}catch(e){$('authPanel').classList.remove('hidden');}})();
const originalShowApp=showApp;
showApp=async()=>{const {user}=await request('/api/me');currentUserId=user.id;$('authPanel').classList.add('hidden');$('appPanel').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');$('navUser').textContent='Hello, '+user.username;$('profileName').textContent='@'+user.username;$('bio').value=user.bio||'';await loadUsers();await loadFeed();};
