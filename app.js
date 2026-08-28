const DB_NAME = "MyAcademicHubV2";
const DB_VERSION = 1;
const FILE_STORE = "files";

const KEY = "academicHubV2Data";
const defaultSubjects = Array.from({length:10}, (_,i)=>({
  id: crypto.randomUUID(), name:`Subject ${i+1}`,
  folders:["Lectures","Quizzes","PETA","Assignments","Projects","Reviewers","Code","Other Files"]
}));

let state = JSON.parse(localStorage.getItem(KEY)) || {
  subjects: defaultSubjects,
  quizzes: [], petas: [], assignments: [], projects: [],
  activities: [], trash: [], settings:{theme:"light",profile:"Student",site:"MY ACADEMIC HUB"}
};
let currentPage = "dashboard";
let currentSubject = null;
let currentFolder = null;
let codeFileId = null;

const $ = s => document.querySelector(s);
const content = $("#content");
const overlay = $("#overlay");
const modalBody = $("#modalBody");

function save(){ localStorage.setItem(KEY, JSON.stringify(state)); updateStorage(); }
function esc(v){return String(v??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>t.classList.remove("show"),2200)}
function subjectName(id){return state.subjects.find(s=>s.id===id)?.name || "Unknown Subject";}
function formatSize(n){if(!n)return"0 B";const u=["B","KB","MB","GB"];const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),3);return `${(n/Math.pow(1024,i)).toFixed(i?1:0)} ${u[i]}`}
function ext(name){return name.split(".").pop().toLowerCase();}
function iconFor(name){const e=ext(name);return ({pdf:"fa-file-pdf",doc:"fa-file-word",docx:"fa-file-word",ppt:"fa-file-powerpoint",pptx:"fa-file-powerpoint",xls:"fa-file-excel",xlsx:"fa-file-excel",zip:"fa-file-zipper",html:"fa-html5",css:"fa-css3-alt",js:"fa-js",java:"fa-code",py:"fa-python",c:"fa-code",cpp:"fa-code",jpg:"fa-image",jpeg:"fa-image",png:"fa-image",gif:"fa-image",txt:"fa-file-lines"})[e]||"fa-file"};
function statusClass(s){return /completed|submitted/i.test(s)?"green":/pending|not started/i.test(s)?"yellow":"badge"}
function today(){const d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate())}
function deadlineStatus(date){
  if(!date)return"";
  const d=new Date(date+"T00:00:00"), t=today();
  const n=Math.ceil((d-t)/86400000);
  if(n<0)return"Overdue"; if(n===0)return"Due Today"; if(n<=3)return"Due Soon"; return"Upcoming";
}

function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(FILE_STORE))db.createObjectStore(FILE_STORE,{keyPath:"id"})};
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
async function putFile(file, subjectId, category){
  const db=await openDB();
  const data={id:crypto.randomUUID(),name:file.name,type:file.type||"application/octet-stream",size:file.size,lastModified:file.lastModified,subjectId,category,date:new Date().toISOString(),favorite:false,blob:file};
  await new Promise((res,rej)=>{const tx=db.transaction(FILE_STORE,"readwrite");tx.objectStore(FILE_STORE).put(data);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
  db.close();return data;
}
async function getFiles(){
  const db=await openDB();
  return new Promise((res,rej)=>{const tx=db.transaction(FILE_STORE,"readonly"),r=tx.objectStore(FILE_STORE).getAll();r.onsuccess=()=>{db.close();res(r.result)};r.onerror=()=>rej(r.error)});
}
async function getFile(id){
  const db=await openDB();return new Promise((res,rej)=>{const r=db.transaction(FILE_STORE,"readonly").objectStore(FILE_STORE).get(id);r.onsuccess=()=>{db.close();res(r.result)};r.onerror=()=>rej(r.error)});
}
async function deleteStoredFile(id){
  const db=await openDB();return new Promise((res,rej)=>{const tx=db.transaction(FILE_STORE,"readwrite");tx.objectStore(FILE_STORE).delete(id);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
}
async function clearStoredFiles(){const db=await openDB();return new Promise((res,rej)=>{const tx=db.transaction(FILE_STORE,"readwrite");tx.objectStore(FILE_STORE).clear();tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})}

async function updateStorage(){
  try{
    const files=await getFiles();const bytes=files.reduce((a,f)=>a+(f.size||0),0);
    $("#storageText").textContent=`${files.length} files · ${formatSize(bytes)} used`;
    $("#storageBar").style.width=Math.min(100,bytes/(100*1024*1024)*100)+"%";
  }catch{}
}

function applyTheme(){
  document.body.classList.toggle("dark",state.settings.theme==="dark");
  $("#themeBtn").innerHTML=state.settings.theme==="dark"?'<i class="fa-solid fa-sun"></i>':'<i class="fa-solid fa-moon"></i>';
}
function updateProfile(){
  const n=state.settings.profile||"Student";
  $("#profileNameSide").textContent=n;$("#profileNameTop").textContent=n;
  const initials=n.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"S";
  $("#avatar").textContent=initials;$("#avatarTop").textContent=initials;
}
function setActive(page){
  document.querySelectorAll(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.page===page));
}
function navigate(page){currentPage=page;setActive(page);render(page);$("#sidebar").classList.remove("open")}

document.querySelectorAll(".nav-link").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
$("#menuBtn").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#themeBtn").addEventListener("click",()=>{state.settings.theme=state.settings.theme==="dark"?"light":"dark";save();applyTheme()});
$("#modalX").addEventListener("click",closeModal);
overlay.addEventListener("click",e=>{if(e.target===overlay)closeModal()});
$("#quickUpload").addEventListener("click",()=>uploadModal());
$("#globalSearch").addEventListener("input",e=>globalSearch(e.target.value));
document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("#globalSearch").focus()}});

function openModal(html){modalBody.innerHTML=html;overlay.classList.add("show")}
function closeModal(){overlay.classList.remove("show")}

async function render(page){
  if(page==="dashboard")return renderDashboard();
  if(page==="subjects")return renderSubjects();
  if(page==="files")return renderFiles();
  if(page==="quizzes")return renderQuizzes();
  if(page==="peta")return renderPeta();
  if(page==="assignments")return renderAssignments();
  if(page==="projects")return renderProjects();
  if(page==="reviewers")return renderReviewers();
  if(page==="code")return renderCode();
  if(page==="calendar")return renderCalendar();
  if(page==="favorites")return renderFavorites();
  if(page==="trash")return renderTrash();
  if(page==="settings")return renderSettings();
}

async function renderDashboard(){
  const files=await getFiles(); window.__filesCache=files;
  const pending=state.quizzes.filter(x=>x.status!=="Completed").length+
    state.petas.filter(x=>x.status!=="Completed").length+
    state.assignments.filter(x=>!["Completed","Submitted"].includes(x.status)).length+
    state.projects.filter(x=>x.progress<100).length;
  const completed=state.quizzes.filter(x=>x.status==="Completed").length+
    state.petas.filter(x=>x.status==="Completed").length+
    state.assignments.filter(x=>["Completed","Submitted"].includes(x.status)).length+
    state.projects.filter(x=>x.progress>=100).length;
  const deadlines=[...state.quizzes,...state.petas,...state.assignments,...state.projects,...state.activities]
    .filter(x=>x.deadline).sort((a,b)=>a.deadline.localeCompare(b.deadline)).slice(0,5);

  content.innerHTML=`
    <div class="page-head"><div><h1>Good day, ${esc(state.settings.profile||"Student")} 👋</h1><p>Everything you need for school, organized in one workspace.</p></div>
      <div class="actions"><button class="btn primary" onclick="uploadModal()"><i class="fa-solid fa-cloud-arrow-up"></i> Upload File</button><button class="btn secondary" onclick="taskModal()"><i class="fa-solid fa-plus"></i> Add Task</button></div></div>
    <div class="stats">
      ${stat("Subjects",state.subjects.length,"fa-book-open")}
      ${stat("Files",files.length,"fa-folder-open")}
      ${stat("Pending",pending,"fa-clock")}
      ${stat("Completed",completed,"fa-check")}
      ${stat("Deadlines",deadlines.length,"fa-calendar-days")}
    </div>
    <div class="section-head"><h2>My Subjects</h2><span>${state.subjects.length} subjects</span></div>
    <div class="subject-grid">${state.subjects.map(subjectCard).join("")}</div>
    <div class="bottom-grid">
      <div class="card"><div class="card-head"><h3>Recently Added</h3><span>${files.length} files</span></div>${files.sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,5).map(fileRow).join("")||empty("No files uploaded yet.")}</div>
      <div class="card"><div class="card-head"><h3>Upcoming</h3><span>Next requirements</span></div>${deadlines.map(x=>`<div class="file-row"><div><div class="file-name">${esc(x.title||x.name)}</div><div class="file-sub">${esc(x.deadline)}</div></div><span class="badge ${deadlineStatus(x.deadline)==="Overdue"?"red":deadlineStatus(x.deadline)==="Due Soon"?"yellow":""}">${deadlineStatus(x.deadline)}</span></div>`).join("")||empty("No deadlines yet.")}</div>
    </div>`;
}
function stat(t,n,i){return `<div class="stat"><div class="stat-top"><span>${t}</span><div class="stat-icon"><i class="fa-solid ${i}"></i></div></div><div class="stat-number">${n}</div></div>`}
function subjectCard(s){
  const count = window.__filesCache?.filter(f=>f.subjectId===s.id).length || 0;
  const pct=Math.min(100,count*10);
  return `<div class="subject-card"><div class="subject-icon"><i class="fa-solid fa-book"></i></div><h3>${esc(s.name)}</h3><div class="meta">${count} files</div><div class="progress"><div style="width:${pct}%"></div></div><div class="progress-label"><span>Organized</span><b>${pct}%</b></div><button class="btn secondary card-btn" onclick="openSubject('${s.id}')">Open Subject</button></div>`;
}
function fileRow(f){
  return `<div class="file-row"><div class="file-left"><div class="file-icon"><i class="fa-solid ${iconFor(f.name)}"></i></div><div style="min-width:0"><div class="file-name">${esc(f.name)}</div><div class="file-sub">${esc(subjectName(f.subjectId))} · ${esc(f.category)} · ${formatSize(f.size)}</div></div></div><div class="file-actions"><button class="mini" onclick="previewFile('${f.id}')" title="Open"><i class="fa-solid fa-eye"></i></button><button class="mini" onclick="downloadFile('${f.id}')" title="Download"><i class="fa-solid fa-download"></i></button><button class="mini" onclick="toggleFavorite('${f.id}')" title="Favorite"><i class="fa-${f.favorite?"solid":"regular"} fa-star"></i></button><button class="mini" onclick="renameFile('${f.id}')" title="Rename"><i class="fa-solid fa-pen"></i></button><button class="mini" onclick="moveToTrash('${f.id}')" title="Delete"><i class="fa-solid fa-trash"></i></button></div></div>`;
}
function empty(msg){return `<div class="empty"><i class="fa-solid fa-box-open"></i><p>${esc(msg)}</p></div>`}

async function renderSubjects(){
  const files=await getFiles();window.__filesCache=files;
  content.innerHTML=`<div class="page-head"><div><h1>My Subjects</h1><p>Rename and organize your 10 subjects.</p></div><button class="btn primary" onclick="addSubject()"><i class="fa-solid fa-plus"></i> Add Subject</button></div><div class="subject-grid">${state.subjects.map(s=>`<div class="subject-card"><div class="subject-icon"><i class="fa-solid fa-book"></i></div><h3>${esc(s.name)}</h3><div class="meta">${files.filter(f=>f.subjectId===s.id).length} files</div><div class="actions" style="margin-top:12px"><button class="btn secondary" onclick="openSubject('${s.id}')">Open</button><button class="btn secondary" onclick="renameSubject('${s.id}')"><i class="fa-solid fa-pen"></i></button></div></div>`).join("")}</div>`;
}
function addSubject(){const n=prompt("Subject name:");if(!n?.trim())return;state.subjects.push({id:crypto.randomUUID(),name:n.trim(),folders:["Lectures","Quizzes","PETA","Assignments","Projects","Reviewers","Code","Other Files"]});save();renderSubjects()}
function renameSubject(id){const s=state.subjects.find(x=>x.id===id);const n=prompt("Rename subject:",s.name);if(n?.trim()){s.name=n.trim();save();renderSubjects()}}

function openSubject(id){currentSubject=state.subjects.find(s=>s.id===id);currentFolder=null;renderSubject()}
async function renderSubject(){
  const files=(await getFiles()).filter(f=>f.subjectId===currentSubject.id);
  content.innerHTML=`<div class="breadcrumb">Dashboard / ${esc(currentSubject.name)}</div>
  <div class="subject-hero"><div class="page-head" style="margin:0"><div><h1>${esc(currentSubject.name)}</h1><p>${files.length} files in this subject</p></div>
  <div class="actions"><button class="btn primary" onclick="uploadModal('${currentSubject.id}')">Upload</button><button class="btn secondary" onclick="quizModal('${currentSubject.id}')">Add Quiz</button><button class="btn secondary" onclick="petaModal('${currentSubject.id}')">Add PETA</button><button class="btn secondary" onclick="assignmentModal('${currentSubject.id}')">Assignment</button><button class="btn secondary" onclick="projectModal('${currentSubject.id}')">Project</button></div></div></div>
  <div class="section-head"><h2>Folders</h2><button class="btn secondary" onclick="newFolder()">New Folder</button></div>
  <div class="folder-grid">${currentSubject.folders.map(f=>`<div class="folder" onclick="openFolder('${esc(f)}')"><i class="fa-solid fa-folder"></i><strong>${esc(f)}</strong><small>${files.filter(x=>x.category===f).length} files</small></div>`).join("")}</div>
  <div class="card" style="margin-top:18px"><div class="card-head"><h3>${currentFolder?esc(currentFolder):"All Files"}</h3><span>${files.filter(x=>!currentFolder||x.category===currentFolder).length} files</span></div>${files.filter(x=>!currentFolder||x.category===currentFolder).map(fileRow).join("")||empty("This folder is empty.")}</div>`;
}
function openFolder(f){currentFolder=f;renderSubject()}
function newFolder(){const n=prompt("New folder name:");if(n?.trim()&&!currentSubject.folders.includes(n.trim())){currentSubject.folders.push(n.trim());save();renderSubject()}}

function uploadModal(subjectId=null,category="Other Files"){
  const sid=subjectId||currentSubject?.id||state.subjects[0].id;
  const s=state.subjects.find(x=>x.id===sid);
  openModal(`<h2>Upload School Files</h2><div class="form"><div><label>Subject</label><select id="upSubject">${state.subjects.map(x=>`<option value="${x.id}" ${x.id===sid?"selected":""}>${esc(x.name)}</option>`).join("")}</select></div><div><label>Category</label><select id="upCategory">${s.folders.map(x=>`<option ${x===category?"selected":""}>${esc(x)}</option>`).join("")}</select></div><div class="dropzone" id="dropzone"><i class="fa-solid fa-cloud-arrow-up"></i><p>Click to choose files or drag & drop</p><small>PDF, DOCX, PPTX, XLSX, images, ZIP, HTML, CSS, JS, Java, Python, C/C++ and more</small><input id="upFiles" type="file" multiple hidden></div></div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Cancel</button><button class="btn primary" onclick="saveUploads()">Upload Files</button></div>`);
  const dz=$("#dropzone"), inp=$("#upFiles");dz.onclick=()=>inp.click();
  dz.ondragover=e=>{e.preventDefault();dz.style.borderColor="var(--primary)"};dz.ondrop=e=>{e.preventDefault();inp.files=e.dataTransfer.files;dz.style.borderColor="var(--line)";dz.querySelector("p").textContent=`${inp.files.length} file(s) selected`};inp.onchange=()=>{dz.querySelector("p").textContent=`${inp.files.length} file(s) selected`};
}
async function saveUploads(){
  const inp=$("#upFiles");if(!inp.files.length){toast("Choose at least one file.");return}
  for(const f of inp.files)await putFile(f,$("#upSubject").value,$("#upCategory").value);
  closeModal();toast(`${inp.files.length} file(s) uploaded`);updateStorage();render(currentPage);
}

async function renderFiles(){
  const files=await getFiles();
  content.innerHTML=`<div class="page-head"><div><h1>All Files</h1><p>Every file in your Academic Hub.</p></div><button class="btn primary" onclick="uploadModal()">Upload</button></div>
  <div class="toolbar"><input id="fileSearch" placeholder="Search files..." oninput="filterFileList()"><select id="fileSubject" onchange="filterFileList()"><option value="">All Subjects</option>${state.subjects.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select><select id="fileSort" onchange="filterFileList()"><option value="date">Newest</option><option value="name">Name</option><option value="size">Largest</option></select></div><div class="card" id="fileList">${files.sort((a,b)=>new Date(b.date)-new Date(a.date)).map(fileRow).join("")||empty("No files uploaded yet.")}</div>`;
}
async function filterFileList(){
  let f=await getFiles(),q=$("#fileSearch").value.toLowerCase(),sid=$("#fileSubject").value,sort=$("#fileSort").value;
  f=f.filter(x=>(!q||x.name.toLowerCase().includes(q)||x.category.toLowerCase().includes(q)||subjectName(x.subjectId).toLowerCase().includes(q))&&(!sid||x.subjectId===sid));
  if(sort==="name")f.sort((a,b)=>a.name.localeCompare(b.name));else if(sort==="size")f.sort((a,b)=>b.size-a.size);else f.sort((a,b)=>new Date(b.date)-new Date(a.date));
  $("#fileList").innerHTML=f.map(fileRow).join("")||empty("No matching files.");
}
async function toggleFavorite(id){const f=await getFile(id);f.favorite=!f.favorite;const db=await openDB();await new Promise((res,rej)=>{const tx=db.transaction(FILE_STORE,"readwrite");tx.objectStore(FILE_STORE).put(f);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});db.close();render(currentPage)}
async function renameFile(id){const f=await getFile(id);const n=prompt("New file name:",f.name);if(!n?.trim())return;f.name=n.trim();const db=await openDB();await new Promise((res,rej)=>{const tx=db.transaction(FILE_STORE,"readwrite");tx.objectStore(FILE_STORE).put(f);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});db.close();render(currentPage)}
async function moveToTrash(id){const f=await getFile(id);if(!confirm(`Move "${f.name}" to Trash?`))return;state.trash.push({id:f.id,name:f.name,subjectId:f.subjectId,category:f.category,size:f.size,date:f.date});save();await deleteStoredFile(id);toast("Moved to Trash");render(currentPage)}
async function downloadFile(id){const f=await getFile(id);if(!f)return;const url=URL.createObjectURL(f.blob),a=document.createElement("a");a.href=url;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function previewFile(id){
  const f=await getFile(id);if(!f)return;
  const url=URL.createObjectURL(f.blob), e=ext(f.name);
  if(["html","txt","css","js","java","py","c","cpp"].includes(e)){const text=await f.blob.text();openModal(`<h2>${esc(f.name)}</h2><div class="code-editor" style="height:60vh"><div class="code-toolbar"><span>${esc(subjectName(f.subjectId))}</span><button class="btn secondary" onclick="copyText(window.__previewText)">Copy</button></div><textarea readonly>${esc(text)}</textarea></div>`);window.__previewText=text}
  else if(f.type.startsWith("image/"))openModal(`<h2>${esc(f.name)}</h2><img src="${url}" style="max-width:100%;max-height:65vh;display:block;margin:auto;border-radius:10px">`);
  else if(f.type==="application/pdf")openModal(`<h2>${esc(f.name)}</h2><iframe src="${url}" style="width:100%;height:65vh;border:0;border-radius:10px"></iframe>`);
  else openModal(`<h2>${esc(f.name)}</h2>${empty("Preview is not available for this file type. Use Download to open it.")}<div class="modal-actions"><button class="btn primary" onclick="downloadFile('${id}')">Download</button></div>`);
}
async function copyText(t){await navigator.clipboard.writeText(t||"");toast("Copied!")}

function quizModal(subjectId=null){
  openModal(`<h2>Add Quiz</h2>${formFields("quiz",subjectId)}<div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Cancel</button><button class="btn primary" onclick="saveQuiz()">Save Quiz</button></div>`);
}
function formFields(type,subjectId){
  const sid=subjectId||currentSubject?.id||state.subjects[0].id;
  if(type==="quiz")return `<div class="form"><div><label>Quiz Title</label><input id="qTitle" placeholder="Quiz #1"></div><div class="form-row"><div><label>Subject</label><select id="qSubject">${subjectOptions(sid)}</select></div><div><label>Date</label><input id="qDate" type="date"></div></div><div class="form-row"><div><label>Score</label><input id="qScore" placeholder="18/20"></div><div><label>Questions</label><input id="qQuestions" type="number" min="1"></div></div><div class="form-row"><div><label>Deadline</label><input id="qDeadline" type="date"></div><div><label>Status</label><select id="qStatus"><option>Not Started</option><option>In Progress</option><option>Completed</option></select></div></div><div><label>Notes</label><textarea id="qNotes"></textarea></div></div>`;
  if(type==="peta")return `<div class="form"><div><label>PETA Title</label><input id="pTitle"></div><div><label>Subject</label><select id="pSubject">${subjectOptions(sid)}</select></div><div><label>Description</label><textarea id="pDesc"></textarea></div><div><label>Instructions</label><textarea id="pInstructions"></textarea></div><div class="form-row"><div><label>Deadline</label><input id="pDeadline" type="date"></div><div><label>Status</label><select id="pStatus"><option>Not Started</option><option>In Progress</option><option>Completed</option></select></div></div><div><label>Grade / Score</label><input id="pGrade"></div><div><label>Notes</label><textarea id="pNotes"></textarea></div></div>`;
  if(type==="assignment")return `<div class="form"><div><label>Assignment Title</label><input id="aTitle"></div><div><label>Subject</label><select id="aSubject">${subjectOptions(sid)}</select></div><div><label>Instructions</label><textarea id="aInstructions"></textarea></div><div class="form-row"><div><label>Deadline</label><input id="aDeadline" type="date"></div><div><label>Status</label><select id="aStatus"><option>Pending</option><option>In Progress</option><option>Completed</option><option>Submitted</option></select></div></div><div><label>Notes</label><textarea id="aNotes"></textarea></div></div>`;
  return `<div class="form"><div><label>Project Name</label><input id="rName"></div><div><label>Subject</label><select id="rSubject">${subjectOptions(sid)}</select></div><div><label>Description</label><textarea id="rDesc"></textarea></div><div class="form-row"><div><label>Deadline</label><input id="rDeadline" type="date"></div><div><label>Progress %</label><input id="rProgress" type="number" min="0" max="100" value="0"></div></div><div><label>Notes</label><textarea id="rNotes"></textarea></div></div>`;
}
function subjectOptions(sid){return state.subjects.map(s=>`<option value="${s.id}" ${s.id===sid?"selected":""}>${esc(s.name)}</option>`).join("")}
function saveQuiz(){state.quizzes.push({id:crypto.randomUUID(),title:$("#qTitle").value,subjectId:$("#qSubject").value,date:$("#qDate").value,score:$("#qScore").value,questions:$("#qQuestions").value,deadline:$("#qDeadline").value,status:$("#qStatus").value,notes:$("#qNotes").value});save();closeModal();toast("Quiz saved");renderQuizzes()}
function petaModal(subjectId=null){openModal(`<h2>Add PETA</h2>${formFields("peta",subjectId)}<div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Cancel</button><button class="btn primary" onclick="savePeta()">Save PETA</button></div>`)}
function savePeta(){state.petas.push({id:crypto.randomUUID(),title:$("#pTitle").value,subjectId:$("#pSubject").value,description:$("#pDesc").value,instructions:$("#pInstructions").value,deadline:$("#pDeadline").value,status:$("#pStatus").value,grade:$("#pGrade").value,notes:$("#pNotes").value});save();closeModal();toast("PETA saved");renderPeta()}
function assignmentModal(subjectId=null){openModal(`<h2>Add Assignment</h2>${formFields("assignment",subjectId)}<div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Cancel</button><button class="btn primary" onclick="saveAssignment()">Save Assignment</button></div>`)}
function saveAssignment(){state.assignments.push({id:crypto.randomUUID(),title:$("#aTitle").value,subjectId:$("#aSubject").value,instructions:$("#aInstructions").value,deadline:$("#aDeadline").value,status:$("#aStatus").value,notes:$("#aNotes").value});save();closeModal();toast("Assignment saved");renderAssignments()}
function projectModal(subjectId=null){openModal(`<h2>Add Project</h2>${formFields("project",subjectId)}<div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Cancel</button><button class="btn primary" onclick="saveProject()">Save Project</button></div>`)}
function saveProject(){state.projects.push({id:crypto.randomUUID(),name:$("#rName").value,subjectId:$("#rSubject").value,description:$("#rDesc").value,deadline:$("#rDeadline").value,progress:Number($("#rProgress").value||0),notes:$("#rNotes").value});save();closeModal();toast("Project saved");renderProjects()}
function taskModal(){openModal(`<h2>Add School Activity</h2><div class="form"><div><label>Activity</label><input id="tTitle"></div><div><label>Subject</label><select id="tSubject">${subjectOptions(state.subjects[0].id)}</select></div><div class="form-row"><div><label>Deadline</label><input id="tDeadline" type="date"></div><div><label>Status</label><select id="tStatus"><option>Pending</option><option>In Progress</option><option>Completed</option></select></div></div></div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Cancel</button><button class="btn primary" onclick="saveTask()">Save Activity</button></div>`)}
function saveTask(){state.activities.push({id:crypto.randomUUID(),title:$("#tTitle").value,subjectId:$("#tSubject").value,deadline:$("#tDeadline").value,status:$("#tStatus").value});save();closeModal();toast("Activity saved");renderDashboard()}

function rowsPage(title,desc,items,type){
  return `<div class="page-head"><div><h1>${title}</h1><p>${desc}</p></div><button class="btn primary" onclick="${type}Modal()"><i class="fa-solid fa-plus"></i> Add</button></div><div class="card">${items.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Title</th><th>Subject</th><th>Deadline</th><th>Status</th></tr></thead><tbody>${items.map(x=>`<tr><td><strong>${esc(x.title||x.name)}</strong></td><td>${esc(subjectName(x.subjectId))}</td><td>${esc(x.deadline||"-")}</td><td><span class="badge ${statusClass(x.status)}">${esc(x.status||"")}</span></td></tr>`).join("")}</tbody></table></div>`:empty(`No ${title.toLowerCase()} yet.`)}</div>`;
}
function renderQuizzes(){content.innerHTML=rowsPage("Quizzes","Track quiz dates, scores and deadlines.",state.quizzes,"quiz")}
function renderPeta(){content.innerHTML=rowsPage("PETA","Manage performance tasks and grades.",state.petas,"peta")}
function renderAssignments(){content.innerHTML=rowsPage("Assignments","Manage school assignments and submission status.",state.assignments,"assignment")}
function renderProjects(){content.innerHTML=rowsPage("Projects","Track projects and progress.",state.projects,"project")}

async function renderReviewers(){const files=(await getFiles()).filter(f=>f.category==="Reviewers");content.innerHTML=`<div class="page-head"><div><h1>Reviewers</h1><p>Study materials organized by subject.</p></div><button class="btn primary" onclick="uploadModal(null,'Reviewers')">Upload Reviewer</button></div><div class="card">${files.map(fileRow).join("")||empty("No reviewers uploaded yet.")}</div>`}
async function renderFavorites(){const files=(await getFiles()).filter(f=>f.favorite);content.innerHTML=`<div class="page-head"><div><h1>Favorites ⭐</h1><p>Quick access to important files.</p></div></div><div class="card">${files.map(fileRow).join("")||empty("No favorite files yet.")}</div>`}

async function renderCode(){
  const files=(await getFiles()).filter(f=>["html","css","js","java","py","c","cpp","txt"].includes(ext(f.name)));
  if(!codeFileId&&files[0])codeFileId=files[0].id;
  const selected=files.find(f=>f.id===codeFileId);
  content.innerHTML=`<div class="page-head"><div><h1>Code Workspace</h1><p>View and edit text/code files. Uploaded code is never executed automatically.</p></div><button class="btn primary" onclick="uploadModal(null,'Code')">Upload Code</button></div><div class="code-layout"><div class="card code-list">${files.map(f=>`<div class="code-item ${f.id===codeFileId?"active":""}" onclick="selectCode('${f.id}')"><strong><i class="fa-solid ${iconFor(f.name)}"></i> ${esc(f.name)}</strong><small>${esc(subjectName(f.subjectId))}</small></div>`).join("")||empty("No code files yet.")}</div><div class="code-editor">${selected?`<div class="code-toolbar"><span>${esc(selected.name)}</span><div><button class="btn secondary" onclick="saveCode('${selected.id}')">Save</button><button class="btn secondary" onclick="copyEditor()">Copy</button><button class="btn secondary" onclick="downloadEdited('${selected.id}')">Download</button></div></div><textarea id="codeText" spellcheck="false"></textarea>`:empty("Select a code file.")}</div></div>`;
  if(selected){const text=await selected.blob.text();$("#codeText").value=text}
}
function selectCode(id){codeFileId=id;renderCode()}
async function saveCode(id){const f=await getFile(id);const blob=new Blob([$("#codeText").value],{type:f.type||"text/plain"});f.blob=blob;f.size=blob.size;f.date=new Date().toISOString();const db=await openDB();await new Promise((res,rej)=>{const tx=db.transaction(FILE_STORE,"readwrite");tx.objectStore(FILE_STORE).put(f);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});db.close();toast("Code saved");updateStorage()}
function copyEditor(){copyText($("#codeText")?.value||"")}
async function downloadEdited(id){await saveCode(id);await downloadFile(id)}

function renderCalendar(){
  const all=[...state.quizzes.map(x=>({...x,type:"Quiz"})),...state.petas.map(x=>({...x,type:"PETA"})),...state.assignments.map(x=>({...x,type:"Assignment"})),...state.projects.map(x=>({...x,title:x.name,type:"Project"})),...state.activities.map(x=>({...x,type:"Activity"}))].filter(x=>x.deadline).sort((a,b)=>a.deadline.localeCompare(b.deadline));
  content.innerHTML=`<div class="page-head"><div><h1>Calendar / Deadlines</h1><p>All your school deadlines in one place.</p></div><button class="btn primary" onclick="taskModal()">Add Activity</button></div><div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Requirement</th><th>Type</th><th>Subject</th><th>Deadline</th><th>Alert</th></tr></thead><tbody>${all.map(x=>`<tr><td>${esc(x.title)}</td><td>${esc(x.type)}</td><td>${esc(subjectName(x.subjectId))}</td><td>${esc(x.deadline)}</td><td><span class="badge ${deadlineStatus(x.deadline)==="Overdue"?"red":deadlineStatus(x.deadline)==="Due Soon"?"yellow":"green"}">${deadlineStatus(x.deadline)}</span></td></tr>`).join("")}</tbody></table></div></div>`;
}
function renderTrash(){content.innerHTML=`<div class="page-head"><div><h1>Trash</h1><p>Recently deleted file records.</p></div></div><div class="card">${state.trash.map(x=>`<div class="file-row"><div><div class="file-name">${esc(x.name)}</div><div class="file-sub">${esc(subjectName(x.subjectId))} · ${formatSize(x.size)}</div></div><button class="btn secondary" onclick="restoreTrash('${x.id}')">Restore</button></div>`).join("")||empty("Trash is empty.")}</div>`}
async function restoreTrash(id){const x=state.trash.find(t=>t.id===id);if(!x)return;toast("The original file content was deleted; restore restores the record only.");state.trash=state.trash.filter(t=>t.id!==id);save();renderTrash()}
function renderSettings(){content.innerHTML=`<div class="page-head"><div><h1>Settings</h1><p>Customize and protect your Academic Hub data.</p></div></div><div class="settings-grid"><div class="card"><h3 style="font-size:13px;margin-bottom:14px">Profile</h3><div class="form"><div><label>Profile Name</label><input id="setProfile" value="${esc(state.settings.profile)}"></div><div><label>Website Name</label><input id="setSite" value="${esc(state.settings.site)}"></div><button class="btn primary" onclick="saveSettings()">Save Settings</button></div></div><div class="card"><h3 style="font-size:13px;margin-bottom:14px">Data Management</h3><div class="actions"><button class="btn secondary" onclick="exportBackup()">Export Backup</button><button class="btn secondary" onclick="importBackup()">Import Backup</button><button class="btn danger" onclick="clearEverything()">Clear All Data</button></div><p style="font-size:10px;color:var(--muted);margin-top:12px">Backup includes subjects, tasks and file metadata. Browser file contents are stored separately in IndexedDB.</p></div></div>`}
function saveSettings(){state.settings.profile=$("#setProfile").value.trim()||"Student";state.settings.site=$("#setSite").value.trim()||"MY ACADEMIC HUB";save();updateProfile();toast("Settings saved")}
function exportBackup(){const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="my-academic-hub-backup.json";a.click();URL.revokeObjectURL(url)}
function importBackup(){const i=document.createElement("input");i.type="file";i.accept=".json";i.onchange=()=>{const r=new FileReader();r.onload=()=>{try{state=JSON.parse(r.result);save();applyTheme();updateProfile();toast("Backup imported");render("dashboard")}catch{toast("Invalid backup file")}};r.readAsText(i.files[0])};i.click()}
async function clearEverything(){if(!confirm("Delete ALL Academic Hub data? This cannot be undone."))return;localStorage.removeItem(KEY);await clearStoredFiles();location.reload()}

async function globalSearch(q){
  q=q.trim().toLowerCase();if(!q)return render(currentPage);
  const files=await getFiles(), f=files.filter(x=>(x.name+" "+x.category+" "+subjectName(x.subjectId)).toLowerCase().includes(q));
  const qs=state.quizzes.filter(x=>(x.title+" "+x.notes+" "+subjectName(x.subjectId)).toLowerCase().includes(q));
  const ps=state.petas.filter(x=>(x.title+" "+x.description+" "+x.notes+" "+subjectName(x.subjectId)).toLowerCase().includes(q));
  const as=state.assignments.filter(x=>(x.title+" "+x.instructions+" "+x.notes+" "+subjectName(x.subjectId)).toLowerCase().includes(q));
  const rs=state.projects.filter(x=>(x.name+" "+x.description+" "+x.notes+" "+subjectName(x.subjectId)).toLowerCase().includes(q));
  content.innerHTML=`<div class="page-head"><div><h1>Search</h1><p>Results for “${esc(q)}”</p></div></div><div class="card"><div class="card-head"><h3>Files (${f.length})</h3></div>${f.map(fileRow).join("")||empty("No matching files.")}</div><div class="card" style="margin-top:14px"><div class="card-head"><h3>School Work</h3></div>${[...qs,...ps,...as,...rs].map(x=>`<div class="file-row"><div><div class="file-name">${esc(x.title||x.name)}</div><div class="file-sub">${esc(subjectName(x.subjectId))}</div></div><span class="badge">${x.status||"Project"}</span></div>`).join("")||empty("No matching quizzes, PETA, assignments or projects.")}</div>`;
}

async function init(){
  applyTheme();updateProfile();window.__filesCache=await getFiles();await updateStorage();render("dashboard");
}
init();
