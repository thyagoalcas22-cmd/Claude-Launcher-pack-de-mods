#!/usr/bin/env node
'use strict';
// external-support-v1 (no borres esta línea: ClaudeLauncher la usa para saber que esta herramienta está al día)
/**
 * Genera manifest.json a partir de la carpeta pack/ de este repositorio.
 *
 *   node tools/build-manifest.js
 *
 * Todo lo que pongas dentro de pack/ se copia a la instancia de los jugadores respetando las subcarpetas:
 *   pack/mods/hermandades.jar        ->  <instancia>/game/mods/hermandades.jar
 *   pack/config/algo.json            ->  <instancia>/game/config/algo.json
 *   pack/resourcepacks/mi-pack.zip   ->  <instancia>/game/resourcepacks/mi-pack.zip
 *
 * Opciones en pack.config.json (junto a este repo):
 *   name      nombre del pack
 *   modrinth  lista de mods de Modrinth: [{"slug":"sodium"}, {"slug":"lithium","version":"mc1.21.1-0.13.0"}]
 *   baseMods  (opcional) reemplaza los mods base del launcher (por defecto fabric-api y customskinloader)
 *   external  (lo escribe ClaudeLauncher solo) archivos grandes alojados en una Release
 *   once      carpetas cuyos archivos solo se copian si el jugador no los tiene (por defecto ["config/"])
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const packDir = path.join(root, 'pack');
const cfgFile = path.join(root, 'pack.config.json');

const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {};
const once = (cfg.once || ['config/']).map((p) => p.replace(/\\/g, '/'));

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(full);
    else if (e.name !== '.gitkeep' && e.name !== '.DS_Store' && e.name !== 'Thumbs.db') yield full;
  }
}

const sha1 = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');

const files = [];
if (fs.existsSync(packDir)) {
  for (const full of walk(packDir)) {
    const rel = path.relative(packDir, full).split(path.sep).join('/');
    if (rel.includes('..')) continue;
    const entry = {
      path: rel,
      url: 'pack/' + rel.split('/').map(encodeURIComponent).join('/'),
      sha1: sha1(full),
      size: fs.statSync(full).size,
    };
    if (once.some((p) => rel.startsWith(p))) entry.mode = 'once';
    files.push(entry);
  }
}
// Archivos grandes (hasta 2 GB): viven como archivos de una Release de GitHub y se anotan en pack.config.json -> "external".
const have = new Set(files.map((f) => f.path));
for (const e of Array.isArray(cfg.external) ? cfg.external : []) {
  if (!e || !e.path || !e.url || !e.sha1 || have.has(e.path) || String(e.path).includes('..')) continue;
  const entry = { path: e.path, url: e.url, sha1: e.sha1, size: e.size };
  if (once.some((p) => e.path.startsWith(p))) entry.mode = 'once';
  files.push(entry);
}
files.sort((a, b) => a.path.localeCompare(b.path));

const manifest = { name: cfg.name || 'Pack', files };
if (Array.isArray(cfg.modrinth) && cfg.modrinth.length) manifest.modrinth = cfg.modrinth;
if (Array.isArray(cfg.baseMods)) manifest.baseMods = cfg.baseMods;
manifest.version = crypto.createHash('sha1').update(JSON.stringify([files, manifest.modrinth || [], manifest.baseMods || null])).digest('hex').slice(0, 7);

const out = path.join(root, 'manifest.json');
const next = JSON.stringify(manifest, null, 2) + '\n';
const prev = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
if (prev !== next) fs.writeFileSync(out, next);
console.log(`manifest.json ${prev === next ? 'sin cambios' : 'actualizado'} · versión ${manifest.version} · ${files.length} archivos` + (manifest.modrinth ? ` + ${manifest.modrinth.length} de Modrinth` : ''));
