#!/usr/bin/env node
// Projects of OpenForeman. Vocabulary: REPOSITORY = the code (git repo); PROJECT = a code goal across one or more repositories,
// on its own branch and in its own working copy (worktree); TASK = a one-off action, sometimes attached to a project.
// Output: JSON.
//   node tools/project.js repos                       git repositories of the Mac (name, path, GitHub, default branch)
//   node tools/project.js list                        projects, with the git state of their copies
//   node tools/project.js active                      active projects (id, name, description, keywords, paths)
//   node tools/project.js create '{"name":…,"description":…,"keywords":["…"],"repos":["/path/of/repository",…],"newRepo":"name","direct":false,"base":"…","branch":"feature/…"}'
//        repos: existing repositories (one working copy each); newRepo: creates ~/Documents/<name> (git init, no GitHub);
//        direct: a single existing repository, work in the repository itself without a copy (e.g. a dashboard running live).
//   node tools/project.js update <id> '{"status":"active|paused|done","description":…,"keywords":[…]}'
//   node tools/project.js match "<text of a task>"    probable project (keywords, no model) or null
//   node tools/project.js brief <id>                  instructions for an agent working in this project
//   node tools/project.js push <id>                   pushes its branches; a repository without GitHub first gets a PRIVATE GitHub repository
//   node tools/project.js link <task> <id|none>       attaches a task to a project (or detaches it)
// No deletion: a finished project goes to "done", its copies stay until the person removes them.
'use strict';
const P = require('../projects');
const [cmd, a, b] = process.argv.slice(2);
const out = (v) => process.stdout.write(JSON.stringify(v, null, 1) + '\n');
const parse = (x) => { try { return JSON.parse(x || '{}'); } catch (e) { throw new Error('Invalid JSON: ' + e.message); } };
try {
  if (cmd === 'repos') out(P.repos(true));
  else if (cmd === 'list') out(P.view());
  else if (cmd === 'active') out(P.active().map((p) => ({ id: p.id, name: p.name, description: p.description, keywords: p.keywords, repos: p.repos, branch: p.branch })));
  else if (cmd === 'create') out(P.create(parse(a)));
  else if (cmd === 'update') out(P.update(a, parse(b)));
  else if (cmd === 'match') out(P.match(process.argv.slice(3).join(' ')));
  else if (cmd === 'brief') { const p = P.get(a); if (!p) throw new Error('Unknown project'); process.stdout.write(P.brief(p) + '\n'); }
  else if (cmd === 'push') out(P.push(a));
  else if (cmd === 'link') out(require('../store').update(a, { project: b === 'none' ? null : b }));
  else { console.error('Commands: repos | list | active | create JSON | update ID JSON | match TEXT | brief ID | push ID | link TASK ID|none'); process.exit(2); }
} catch (e) { console.error(e.message); process.exit(1); }
