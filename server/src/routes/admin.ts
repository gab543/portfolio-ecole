import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { del, head } from '@vercel/blob';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { inTransaction, query } from '../database.js';
import { HttpError, isPostgresForeignKeyViolation, isPostgresUniqueViolation } from '../errors.js';
import { checkRateLimit, createSession, destroySession, hashPassword, requireAdmin, requireSameOrigin, verifyPassword, type AuthenticatedRequest } from '../security.js';
import { asRecord, normalizeEmail, readBoolean, readHref, readInteger, readNullableDate, readNullableUrl, readPage, readRequiredUrl, readSlug, readStringArray, readText, readUuid, readUuidArray } from '../validation.js';

export const adminRouter = Router();
function isVerifiedBlobCallbackCandidate(request: import('express').Request): boolean {
  return request.method === 'POST' && request.path === '/media/upload' &&
    typeof request.body === 'object' && request.body !== null && request.body.type === 'blob.upload-completed';
}
adminRouter.use((request,response,next)=>isVerifiedBlobCallbackCandidate(request)?next():requireSameOrigin(request,response,next));

adminRouter.post('/session', async (request, response) => {
  const body = asRecord(request.body);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password || password.length > 200) throw new HttpError(400, 'password is required.', 'invalid_field');
  const ip = request.ip || 'unknown';
  const [ipLimit, emailLimit] = await Promise.all([
    checkRateLimit('admin-login-ip', ip, 8, 15 * 60),
    checkRateLimit('admin-login-email', email, 8, 15 * 60),
  ]);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    response.setHeader('Retry-After', String(Math.max(ipLimit.retryAfterSeconds, emailLimit.retryAfterSeconds)));
    throw new HttpError(429, 'Too many login attempts. Please try again later.', 'rate_limited');
  }
  const result = await query<{ id: string; email: string; password_hash: string }>(
    'SELECT id, email, password_hash FROM admins WHERE lower(email) = $1', [email],
  );
  const admin = result.rows[0];
  if (!await verifyPassword(password, admin?.password_hash)) throw new HttpError(401, 'Invalid email or password.', 'invalid_credentials');
  await query('UPDATE admins SET last_login_at = now() WHERE id = $1', [admin!.id]);
  await createSession({ id: admin!.id, email: admin!.email }, response);
  response.json({ admin: { id: admin!.id, email: admin!.email } });
});

adminRouter.get('/session', requireAdmin, (request, response) => {
  const { id, email } = (request as AuthenticatedRequest).admin!;
  response.json({ admin: { id, email } });
});
adminRouter.delete('/session', async (request, response) => {
  await destroySession(request, response);
  response.status(204).end();
});
adminRouter.put('/password', requireAdmin, async (request, response) => {
  const admin = (request as AuthenticatedRequest).admin!;
  const body = asRecord(request.body);
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  if (!currentPassword || currentPassword.length > 200) throw new HttpError(400, 'currentPassword is required.', 'invalid_field');
  if (!newPassword || newPassword.length > 200) throw new HttpError(400, 'newPassword is required.', 'invalid_field');
  if (newPassword.length < 12) throw new HttpError(400, 'New password must contain at least 12 characters.', 'weak_password');
  const result = await query<{ password_hash: string }>('SELECT password_hash FROM admins WHERE id = $1', [admin.id]);
  if (!await verifyPassword(currentPassword, result.rows[0]?.password_hash)) throw new HttpError(401, 'Current password is incorrect.', 'invalid_credentials');
  await query('UPDATE admins SET password_hash = $1, updated_at = now() WHERE id = $2', [await hashPassword(newPassword), admin.id]);
  await query('DELETE FROM admin_sessions WHERE admin_id = $1', [admin.id]);
  await createSession(admin, response);
  response.json({ changed: true });
});

adminRouter.use((request,response,next)=>isVerifiedBlobCallbackCandidate(request)?next():requireAdmin(request as AuthenticatedRequest,response,next));

adminRouter.get('/profile', async (_request, response) => {
  const result = await query(`SELECT full_name AS "fullName", role, location, about, hero_title AS "heroTitle",
    hero_intro AS "heroIntro", availability, hero_primary_label AS "heroPrimaryLabel",
    hero_primary_href AS "heroPrimaryHref", hero_secondary_label AS "heroSecondaryLabel",
    hero_secondary_href AS "heroSecondaryHref", portrait_media_id AS "portraitMediaId",
    cv_media_id AS "cvMediaId", updated_at AS "updatedAt" FROM portfolio_profile WHERE id = 1`);
  response.json(result.rows[0] ?? null);
});
adminRouter.put('/profile', async (request, response) => {
  const body = asRecord(request.body);
  const portraitId = body.portraitMediaId == null || body.portraitMediaId === '' ? null : readUuid(body.portraitMediaId, 'portraitMediaId');
  const cvId = body.cvMediaId == null || body.cvMediaId === '' ? null : readUuid(body.cvMediaId, 'cvMediaId');
  const fields = [
    readText(body, 'fullName', { required: true, max: 160 }), readText(body, 'role', { max: 200 }),
    readText(body, 'location', { max: 200 }), readText(body, 'about', { max: 12_000 }),
    readText(body, 'heroTitle', { required: true, max: 240 }), readText(body, 'heroIntro', { max: 4_000 }),
    readText(body, 'availability', { max: 500 }), readText(body, 'heroPrimaryLabel', { max: 100 }),
    readHref(body, 'heroPrimaryHref', '#projets'), readText(body, 'heroSecondaryLabel', { max: 100 }),
    readHref(body, 'heroSecondaryHref', '#contact'), portraitId, cvId,
  ];
  const result = await query(
    `UPDATE portfolio_profile SET full_name=$1, role=$2, location=$3, about=$4, hero_title=$5, hero_intro=$6,
       availability=$7, hero_primary_label=$8, hero_primary_href=$9, hero_secondary_label=$10,
       hero_secondary_href=$11, portrait_media_id=$12, cv_media_id=$13, updated_at=now()
     WHERE id=1 RETURNING full_name AS "fullName", role, location, about, hero_title AS "heroTitle",
       hero_intro AS "heroIntro", availability, hero_primary_label AS "heroPrimaryLabel",
       hero_primary_href AS "heroPrimaryHref", hero_secondary_label AS "heroSecondaryLabel",
       hero_secondary_href AS "heroSecondaryHref", portrait_media_id AS "portraitMediaId",
       cv_media_id AS "cvMediaId", updated_at AS "updatedAt"`, fields,
  );
  response.json(result.rows[0]);
});

adminRouter.get('/socials', async (_request, response) => {
  const result = await query('SELECT * FROM social_links ORDER BY sort_order, label');
  response.json({ socials: result.rows });
});
adminRouter.post('/socials', async (request, response) => {
  const body = asRecord(request.body); const id = randomUUID();
  const values = [id, readText(body, 'label', { required: true, max: 100 }), readRequiredUrl(body, 'url'), readText(body, 'icon', { max: 100 }), readInteger(body, 'sortOrder'), readBoolean(body, 'isVisible', true)];
  const result = await query('INSERT INTO social_links(id,label,url,icon,sort_order,is_visible) VALUES($1,$2,$3,$4,$5,$6) RETURNING *', values);
  response.status(201).json(result.rows[0]);
});
adminRouter.put('/socials/:id', async (request, response) => {
  const id = readUuid(request.params.id); const body = asRecord(request.body);
  const result = await query('UPDATE social_links SET label=$2,url=$3,icon=$4,sort_order=$5,is_visible=$6,updated_at=now() WHERE id=$1 RETURNING *', [id, readText(body,'label',{required:true,max:100}),readRequiredUrl(body,'url'),readText(body,'icon',{max:100}),readInteger(body,'sortOrder'),readBoolean(body,'isVisible',true)]);
  if (!result.rows[0]) throw new HttpError(404,'Social link not found.','not_found'); response.json(result.rows[0]);
});
adminRouter.delete('/socials/:id', async (request,response)=>{ const result=await query('DELETE FROM social_links WHERE id=$1 RETURNING id',[readUuid(request.params.id)]); if(!result.rowCount) throw new HttpError(404,'Social link not found.','not_found'); response.status(204).end(); });

adminRouter.get('/categories', async (_request,response)=>{ const result=await query('SELECT * FROM categories ORDER BY sort_order,name'); response.json({categories:result.rows}); });
adminRouter.post('/categories', async (request,response)=>{ const b=asRecord(request.body),id=randomUUID(); const r=await query('INSERT INTO categories(id,name,slug,description,sort_order) VALUES($1,$2,$3,$4,$5) RETURNING *',[id,readText(b,'name',{required:true,max:120}),readSlug(b),readText(b,'description',{max:2000}),readInteger(b,'sortOrder')]); response.status(201).json(r.rows[0]); });
adminRouter.put('/categories/:id', async (request,response)=>{ const b=asRecord(request.body),id=readUuid(request.params.id); const r=await query('UPDATE categories SET name=$2,slug=$3,description=$4,sort_order=$5,updated_at=now() WHERE id=$1 RETURNING *',[id,readText(b,'name',{required:true,max:120}),readSlug(b),readText(b,'description',{max:2000}),readInteger(b,'sortOrder')]); if(!r.rows[0]) throw new HttpError(404,'Category not found.','not_found'); response.json(r.rows[0]); });
adminRouter.delete('/categories/:id', async (request,response)=>{ const r=await query('DELETE FROM categories WHERE id=$1 RETURNING id',[readUuid(request.params.id)]); if(!r.rowCount) throw new HttpError(404,'Category not found.','not_found'); response.status(204).end(); });

adminRouter.get('/skills', async (_request,response)=>{ const r=await query('SELECT * FROM skills ORDER BY sort_order,group_name,name'); response.json({skills:r.rows}); });
adminRouter.post('/skills', async (request,response)=>{ const b=asRecord(request.body); const r=await query('INSERT INTO skills(id,name,group_name,description,sort_order,is_visible) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[randomUUID(),readText(b,'name',{required:true,max:120}),readText(b,'group',{max:100}),readText(b,'description',{max:2000}),readInteger(b,'sortOrder'),readBoolean(b,'isVisible',true)]); response.status(201).json(r.rows[0]); });
adminRouter.put('/skills/:id', async (request,response)=>{ const b=asRecord(request.body); const r=await query('UPDATE skills SET name=$2,group_name=$3,description=$4,sort_order=$5,is_visible=$6,updated_at=now() WHERE id=$1 RETURNING *',[readUuid(request.params.id),readText(b,'name',{required:true,max:120}),readText(b,'group',{max:100}),readText(b,'description',{max:2000}),readInteger(b,'sortOrder'),readBoolean(b,'isVisible',true)]); if(!r.rows[0]) throw new HttpError(404,'Skill not found.','not_found'); response.json(r.rows[0]); });
adminRouter.delete('/skills/:id', async (request,response)=>{ const r=await query('DELETE FROM skills WHERE id=$1 RETURNING id',[readUuid(request.params.id)]); if(!r.rowCount) throw new HttpError(404,'Skill not found.','not_found'); response.status(204).end(); });

adminRouter.get('/experiences', async (_request,response)=>{ const r=await query('SELECT * FROM experiences ORDER BY sort_order,started_at DESC NULLS LAST'); response.json({experiences:r.rows}); });
adminRouter.post('/experiences', async (request,response)=>{ const b=asRecord(request.body); const r=await query('INSERT INTO experiences(id,organization,title,description,location,started_at,completed_at,is_education,is_visible,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[randomUUID(),readText(b,'organization',{required:true,max:200}),readText(b,'title',{required:true,max:200}),readText(b,'description',{max:6000}),readText(b,'location',{max:200}),readNullableDate(b,'startedAt'),readNullableDate(b,'completedAt'),readBoolean(b,'isEducation'),readBoolean(b,'isVisible',true),readInteger(b,'sortOrder')]); response.status(201).json(r.rows[0]); });
adminRouter.put('/experiences/:id', async (request,response)=>{ const b=asRecord(request.body); const r=await query('UPDATE experiences SET organization=$2,title=$3,description=$4,location=$5,started_at=$6,completed_at=$7,is_education=$8,is_visible=$9,sort_order=$10,updated_at=now() WHERE id=$1 RETURNING *',[readUuid(request.params.id),readText(b,'organization',{required:true,max:200}),readText(b,'title',{required:true,max:200}),readText(b,'description',{max:6000}),readText(b,'location',{max:200}),readNullableDate(b,'startedAt'),readNullableDate(b,'completedAt'),readBoolean(b,'isEducation'),readBoolean(b,'isVisible',true),readInteger(b,'sortOrder')]); if(!r.rows[0]) throw new HttpError(404,'Experience not found.','not_found'); response.json(r.rows[0]); });
adminRouter.delete('/experiences/:id', async (request,response)=>{ const r=await query('DELETE FROM experiences WHERE id=$1 RETURNING id',[readUuid(request.params.id)]); if(!r.rowCount) throw new HttpError(404,'Experience not found.','not_found'); response.status(204).end(); });

adminRouter.get('/projects', async (request,response)=>{ const page=readPage(request.query.page,1,100_000), limit=readPage(request.query.limit,50,100); const r=await query(`SELECT p.*,COALESCE((SELECT json_agg(pc.category_id) FROM project_categories pc WHERE pc.project_id=p.id),'[]'::json) AS "categoryIds",COALESCE((SELECT json_agg(ps.skill_id) FROM project_skills ps WHERE ps.project_id=p.id),'[]'::json) AS "skillIds",COALESCE((SELECT json_agg(json_build_object('id',pm.media_id,'altText',pm.alt_text,'sortOrder',pm.sort_order,'isCover',pm.is_cover)) FROM project_media pm WHERE pm.project_id=p.id),'[]'::json) AS media FROM projects p ORDER BY p.sort_order,p.created_at DESC LIMIT $1 OFFSET $2`,[limit,(page-1)*limit]); const total=await query('SELECT count(*)::int AS count FROM projects'); response.json({projects:r.rows,page,limit,total:total.rows[0].count}); });
adminRouter.get('/projects/:id', async (request,response)=>{ const id=readUuid(request.params.id); const r=await query(`SELECT p.*,COALESCE((SELECT json_agg(pc.category_id) FROM project_categories pc WHERE pc.project_id=p.id),'[]'::json) AS "categoryIds",COALESCE((SELECT json_agg(ps.skill_id) FROM project_skills ps WHERE ps.project_id=p.id),'[]'::json) AS "skillIds",COALESCE((SELECT json_agg(json_build_object('id',pm.media_id,'altText',pm.alt_text,'sortOrder',pm.sort_order,'isCover',pm.is_cover)) FROM project_media pm WHERE pm.project_id=p.id),'[]'::json) AS media FROM projects p WHERE p.id=$1`,[id]); if(!r.rows[0]) throw new HttpError(404,'Project not found.','not_found'); response.json(r.rows[0]); });
async function saveProject(requestBody: unknown, id: string, update: boolean) {
  const b=asRecord(requestBody), categories=readUuidArray(b,'categoryIds'), skills=readUuidArray(b,'skillIds');
  const mediaValue=b.media ?? []; if(!Array.isArray(mediaValue)||mediaValue.length>50) throw new HttpError(400,'media must be an array.','invalid_field');
  const media=mediaValue.map((item)=>{ const m=asRecord(item); return {id:readUuid(m.id,'media.id'),altText:readText(m,'altText',{max:500}),sortOrder:readInteger(m,'sortOrder'),isCover:readBoolean(m,'isCover')}; });
  const status=readText(b,'status',{required:true,max:20}); if(status!=='draft'&&status!=='published') throw new HttpError(400,'status must be draft or published.','invalid_field');
  const values=[id,readSlug(b),readText(b,'title',{required:true,max:200}),readText(b,'summary',{max:1000}),readText(b,'description',{max:12000}),readText(b,'context',{max:6000}),readText(b,'challenge',{max:6000}),readText(b,'solution',{max:6000}),readText(b,'results',{max:6000}),readText(b,'role',{max:200}),readStringArray(b,'technologies'),readNullableUrl(b,'repositoryUrl'),readNullableUrl(b,'demoUrl'),status,readBoolean(b,'featured'),readInteger(b,'sortOrder'),readNullableDate(b,'startedAt'),readNullableDate(b,'completedAt')];
  return inTransaction(async(client)=>{
    const sql=update?`UPDATE projects SET slug=$2,title=$3,summary=$4,description=$5,context=$6,challenge=$7,solution=$8,results=$9,role=$10,technologies=$11,repository_url=$12,demo_url=$13,status=$14,is_featured=$15,sort_order=$16,started_at=$17,completed_at=$18,published_at=CASE WHEN $14='published' THEN COALESCE(published_at,now()) ELSE NULL END,updated_at=now() WHERE id=$1 RETURNING *`:`INSERT INTO projects(id,slug,title,summary,description,context,challenge,solution,results,role,technologies,repository_url,demo_url,status,is_featured,sort_order,started_at,completed_at,published_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,CASE WHEN $14='published' THEN now() ELSE NULL END) RETURNING *`;
    const saved=await client.query(sql,values); if(!saved.rows[0]) throw new HttpError(404,'Project not found.','not_found');
    await client.query('DELETE FROM project_categories WHERE project_id=$1',[id]); await client.query('DELETE FROM project_skills WHERE project_id=$1',[id]); await client.query('DELETE FROM project_media WHERE project_id=$1',[id]);
    for(const category of categories) await client.query('INSERT INTO project_categories(project_id,category_id) VALUES($1,$2)',[id,category]);
    for(const skill of skills) await client.query('INSERT INTO project_skills(project_id,skill_id) VALUES($1,$2)',[id,skill]);
    for(const item of media) await client.query('INSERT INTO project_media(project_id,media_id,alt_text,sort_order,is_cover) VALUES($1,$2,$3,$4,$5)',[id,item.id,item.altText,item.sortOrder,item.isCover]);
    return saved.rows[0];
  });
}
adminRouter.post('/projects', async (request,response)=>{ const id=randomUUID(); response.status(201).json(await saveProject(request.body,id,false)); });
adminRouter.put('/projects/:id', async (request,response)=>{ response.json(await saveProject(request.body,readUuid(request.params.id),true)); });
adminRouter.delete('/projects/:id', async (request,response)=>{ const r=await query('DELETE FROM projects WHERE id=$1 RETURNING id',[readUuid(request.params.id)]); if(!r.rowCount) throw new HttpError(404,'Project not found.','not_found'); response.status(204).end(); });

adminRouter.get('/messages', async (request,response)=>{ const page=readPage(request.query.page,1,100_000),limit=readPage(request.query.limit,30,100); const status=typeof request.query.status==='string'?request.query.status:''; if(status&&!['new','read','replied','archived'].includes(status)) throw new HttpError(400,'Invalid message status.','invalid_field'); const r=await query(`SELECT id,name,email,subject,message,status,received_at AS "receivedAt" FROM contact_messages WHERE ($1='' OR status=$1) ORDER BY received_at DESC LIMIT $2 OFFSET $3`,[status,limit,(page-1)*limit]); const total=await query(`SELECT count(*)::int AS count FROM contact_messages WHERE ($1='' OR status=$1)`,[status]); response.json({messages:r.rows,page,limit,total:total.rows[0].count}); });
adminRouter.get('/messages/:id', async (request,response)=>{ const r=await query('SELECT id,name,email,subject,message,status,received_at AS "receivedAt" FROM contact_messages WHERE id=$1',[readUuid(request.params.id)]); if(!r.rows[0]) throw new HttpError(404,'Message not found.','not_found'); response.json(r.rows[0]); });
adminRouter.patch('/messages/:id', async (request,response)=>{ const b=asRecord(request.body),status=readText(b,'status',{required:true,max:20}); if(!['new','read','replied','archived'].includes(status)) throw new HttpError(400,'Invalid message status.','invalid_field'); const r=await query('UPDATE contact_messages SET status=$2 WHERE id=$1 RETURNING id,status',[readUuid(request.params.id),status]); if(!r.rows[0]) throw new HttpError(404,'Message not found.','not_found'); response.json(r.rows[0]); });
adminRouter.delete('/messages/:id', async (request,response)=>{ const r=await query('DELETE FROM contact_messages WHERE id=$1 RETURNING id',[readUuid(request.params.id)]); if(!r.rowCount) throw new HttpError(404,'Message not found.','not_found'); response.status(204).end(); });

adminRouter.get('/media', async (_request,response)=>{ const r=await query('SELECT id,pathname,url,download_url AS "downloadUrl",filename,content_type AS "contentType",size_bytes AS "sizeBytes",alt_text AS "altText",media_kind AS kind,created_at AS "createdAt" FROM media_items ORDER BY created_at DESC'); response.json({media:r.rows}); });
adminRouter.post('/media/upload', async (request,response)=>{
  const admin=(request as AuthenticatedRequest).admin!;
  const body=asRecord(request.body);
  const result=await handleUpload({request,body:body as unknown as HandleUploadBody,
    onBeforeGenerateToken:async(_pathname,clientPayload)=>{
      let payload:Record<string,unknown>; try{payload=asRecord(clientPayload?JSON.parse(clientPayload):{});}catch{throw new HttpError(400,'Invalid upload metadata.','invalid_field');}
      const kind=payload.kind; if(kind!=='image'&&kind!=='cv') throw new HttpError(400,'kind must be image or cv.','invalid_field');
      return {allowedContentTypes:kind==='image'?['image/jpeg','image/png','image/webp','image/avif']:['application/pdf'],maximumSizeInBytes:kind==='image'?8*1024*1024:20*1024*1024,addRandomSuffix:true,tokenPayload:JSON.stringify({adminId:admin.id,kind,altText:typeof payload.altText==='string'?payload.altText.slice(0,500):''})};
    },
    onUploadCompleted:async({blob,tokenPayload})=>{
      try{const p=asRecord(JSON.parse(tokenPayload??'{}')); const filename=decodeURIComponent(blob.pathname.split('/').pop()||'upload').slice(0,255); const metadata=await head(blob.pathname); await query('INSERT INTO media_items(id,pathname,url,download_url,filename,content_type,size_bytes,alt_text,media_kind,uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(pathname) DO UPDATE SET url=EXCLUDED.url,download_url=EXCLUDED.download_url,size_bytes=EXCLUDED.size_bytes',[randomUUID(),blob.pathname,blob.url,blob.downloadUrl,filename,blob.contentType||'application/octet-stream',metadata.size,typeof p.altText==='string'?p.altText:'',p.kind==='cv'?'cv':'image',typeof p.adminId==='string'?p.adminId:null]);}
      catch(error){console.error('Blob upload metadata persistence failed.',error);throw error;}
    },
  });
  response.json(result);
});
adminRouter.patch('/media/:id', async (request,response)=>{ const b=asRecord(request.body); const r=await query('UPDATE media_items SET alt_text=$2 WHERE id=$1 RETURNING id,pathname,url,filename,content_type AS "contentType",size_bytes AS "sizeBytes",alt_text AS "altText",media_kind AS kind',[readUuid(request.params.id),readText(b,'altText',{max:500})]); if(!r.rows[0]) throw new HttpError(404,'Media item not found.','not_found'); response.json(r.rows[0]); });
adminRouter.delete('/media/:id', async (request,response)=>{ const id=readUuid(request.params.id); const r=await query<{pathname:string}>('SELECT pathname FROM media_items WHERE id=$1',[id]); if(!r.rows[0]) throw new HttpError(404,'Media item not found.','not_found'); const refs=await query('SELECT EXISTS(SELECT 1 FROM project_media WHERE media_id=$1) OR EXISTS(SELECT 1 FROM portfolio_profile WHERE portrait_media_id=$1 OR cv_media_id=$1) AS in_use',[id]); if(refs.rows[0].in_use) throw new HttpError(409,'Media item is still in use.','media_in_use'); try{await del(r.rows[0].pathname);}catch(error){console.error('Blob deletion failed.',error);throw new HttpError(502,'Could not delete the stored file.','blob_delete_failed');} await query('DELETE FROM media_items WHERE id=$1',[id]); response.status(204).end(); });

adminRouter.use((error: unknown, _request: unknown, _response: unknown, next: (error?: unknown) => void) => {
  if(isPostgresUniqueViolation(error)) return next(new HttpError(409,'A record with the same unique value already exists.','conflict'));
  if(isPostgresForeignKeyViolation(error)) return next(new HttpError(409,'This record is referenced by other content.','record_in_use'));
  next(error);
});
