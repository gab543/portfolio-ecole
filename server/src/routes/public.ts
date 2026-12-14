import { Router } from 'express';
import { query } from '../database.js';
import { HttpError } from '../errors.js';
import { checkRateLimit, fingerprintKey } from '../security.js';
import { asRecord, normalizeEmail, readText } from '../validation.js';

export const publicRouter = Router();

publicRouter.get('/profile', async (_request, response) => {
  const result = await query(
    `SELECT p.full_name, p.role, p.location, p.about, p.hero_title, p.hero_intro,
            p.availability, p.hero_primary_label, p.hero_primary_href,
            p.hero_secondary_label, p.hero_secondary_href,
            CASE WHEN portrait.id IS NULL THEN NULL ELSE json_build_object(
              'id', portrait.id, 'url', portrait.url, 'altText', portrait.alt_text
            ) END AS portrait,
            CASE WHEN cv.id IS NULL THEN NULL ELSE json_build_object(
              'id', cv.id, 'url', cv.url, 'filename', cv.filename
            ) END AS cv,
            COALESCE((SELECT json_agg(json_build_object(
              'id', s.id, 'label', s.label, 'url', s.url, 'icon', s.icon
            ) ORDER BY s.sort_order, s.label) FROM social_links s WHERE s.is_visible), '[]'::json) AS socials
     FROM portfolio_profile p
     LEFT JOIN media_items portrait ON portrait.id = p.portrait_media_id
     LEFT JOIN media_items cv ON cv.id = p.cv_media_id
     WHERE p.id = 1`,
  );
  response.json(result.rows[0] ?? null);
});

publicRouter.get('/projects', async (request, response) => {
  const featuredOnly = request.query.featured === 'true';
  const result = await query(
    `SELECT p.id, p.slug, p.title, p.summary, p.role, p.technologies,
            p.repository_url AS "repositoryUrl", p.demo_url AS "demoUrl",
            p.is_featured AS featured, p.started_at AS "startedAt", p.completed_at AS "completedAt",
            COALESCE((SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'slug', c.slug)
              ORDER BY c.sort_order, c.name) FROM project_categories pc JOIN categories c ON c.id = pc.category_id
              WHERE pc.project_id = p.id), '[]'::json) AS categories,
            COALESCE((SELECT json_agg(json_build_object(
              'id', m.id, 'url', m.url, 'altText', pm.alt_text, 'isCover', pm.is_cover
            ) ORDER BY pm.sort_order, m.filename) FROM project_media pm JOIN media_items m ON m.id = pm.media_id
              WHERE pm.project_id = p.id), '[]'::json) AS media
     FROM projects p
     WHERE p.status = 'published' AND ($1::boolean = false OR p.is_featured)
     ORDER BY p.is_featured DESC, p.sort_order, p.published_at DESC NULLS LAST, p.created_at DESC`,
    [featuredOnly],
  );
  response.json({ projects: result.rows });
});

publicRouter.get('/projects/:slug', async (request, response) => {
  const result = await query(
    `SELECT p.id, p.slug, p.title, p.summary, p.description, p.context, p.challenge,
            p.solution, p.results, p.role, p.technologies,
            p.repository_url AS "repositoryUrl", p.demo_url AS "demoUrl",
            p.started_at AS "startedAt", p.completed_at AS "completedAt",
            COALESCE((SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'slug', c.slug)
              ORDER BY c.sort_order, c.name) FROM project_categories pc JOIN categories c ON c.id = pc.category_id
              WHERE pc.project_id = p.id), '[]'::json) AS categories,
            COALESCE((SELECT json_agg(json_build_object(
              'id', m.id, 'url', m.url, 'altText', pm.alt_text, 'isCover', pm.is_cover
            ) ORDER BY pm.sort_order, m.filename) FROM project_media pm JOIN media_items m ON m.id = pm.media_id
              WHERE pm.project_id = p.id), '[]'::json) AS media,
            COALESCE((SELECT json_agg(json_build_object('id', s.id, 'name', s.name, 'group', s.group_name)
              ORDER BY s.sort_order, s.name) FROM project_skills ps JOIN skills s ON s.id = ps.skill_id
              WHERE ps.project_id = p.id AND s.is_visible), '[]'::json) AS skills
     FROM projects p
     WHERE p.status = 'published' AND p.slug = $1`,
    [request.params.slug],
  );
  if (!result.rows[0]) throw new HttpError(404, 'Project not found.', 'not_found');
  response.json(result.rows[0]);
});

publicRouter.get('/categories', async (_request, response) => {
  const result = await query(
    `SELECT c.id, c.name, c.slug, c.description
     FROM categories c
     WHERE EXISTS (SELECT 1 FROM project_categories pc JOIN projects p ON p.id = pc.project_id
       WHERE pc.category_id = c.id AND p.status = 'published')
     ORDER BY c.sort_order, c.name`,
  );
  response.json({ categories: result.rows });
});

publicRouter.get('/skills', async (_request, response) => {
  const result = await query(
    `SELECT id, name, group_name AS "group", description
     FROM skills WHERE is_visible ORDER BY sort_order, group_name, name`,
  );
  response.json({ skills: result.rows });
});

publicRouter.get('/experiences', async (_request, response) => {
  const result = await query(
    `SELECT id, organization, title, description, location, started_at AS "startedAt",
            completed_at AS "completedAt", is_education AS "isEducation"
     FROM experiences WHERE is_visible
     ORDER BY sort_order, started_at DESC NULLS LAST, created_at DESC`,
  );
  response.json({ experiences: result.rows });
});

publicRouter.post('/messages', async (request, response) => {
  const body = asRecord(request.body);
  const name = readText(body, 'name', { required: true, max: 120 });
  const email = normalizeEmail(body.email);
  const subject = readText(body, 'subject', { max: 200 });
  const message = readText(body, 'message', { required: true, max: 8_000 });
  const honeypot = readText(body, 'website', { max: 200 });
  if (honeypot) {
    response.status(202).json({ accepted: true });
    return;
  }

  const ip = request.ip || 'unknown';
  const ipLimit = await checkRateLimit('contact-ip', ip, 5, 60 * 60);
  const emailLimit = await checkRateLimit('contact-email', email, 3, 60 * 60);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    response.setHeader('Retry-After', String(Math.max(ipLimit.retryAfterSeconds, emailLimit.retryAfterSeconds)));
    throw new HttpError(429, 'Too many messages. Please try again later.', 'rate_limited');
  }

  const fingerprint = fingerprintKey('contact-ip', ip);
  await query(
    `INSERT INTO contact_messages (id, name, email, subject, message, ip_fingerprint)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5)`,
    [name, email, subject, message, fingerprint],
  );
  response.status(201).json({ accepted: true });
});
