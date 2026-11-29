// boxes/admin/rules.js — reglas de moderación PURAS (sin I/O, testeables).
// El bot grande solo despacha; quién puede qué vive aquí.

/** '591:12@s.whatsapp.net' → '591' */
export function normalizeNum(jid) {
  return String(jid || '').split('@')[0].split(':')[0];
}

/** Rol de un participante en el grupo: 'creator' | 'admin' | 'member'. */
export function participantRole(meta, jid) {
  const n = normalizeNum(jid);
  const p = meta?.participants?.find((x) => normalizeNum(x.id) === n);
  if (!p) return 'member';
  return p.admin === 'superadmin' ? 'creator' : p.admin === 'admin' ? 'admin' : 'member';
}

/**
 * ¿Se permite la acción? Devuelve { ok, reason }.
 * - kick:     sender admin/owner · bot admin · target ni admin ni dueño ni yo
 * - promote:  sender admin/owner · bot admin · target NO es admin aún
 * - demote:   sender admin/owner · bot admin · target es admin (no el dueño)
 */
export function canModerate({
  action,
  isOwner = false,
  senderRole = 'member',
  botRole = 'member',
  targetRole = 'member',
  targetIsSelf = false,
} = {}) {
  const senderOk = isOwner || senderRole === 'admin' || senderRole === 'creator';
  if (!senderOk) {
    return { ok: false, reason: '🔒 Solo los admins del grupo (o el owner) pueden usar esto.' };
  }
  const botOk = botRole === 'admin' || botRole === 'creator';
  if (!botOk) {
    return { ok: false, reason: '🤖 Necesito ser ADMIN del grupo para esto — hazme admin primero.' };
  }

  if (action === 'kick') {
    if (targetIsSelf) return { ok: false, reason: '🤖 Ese soy yo… no me expulso a mí mismo.' };
    if (targetRole === 'creator') return { ok: false, reason: '👑 El dueño del grupo no se toca.' };
    if (targetRole === 'admin') return { ok: false, reason: '🚫 No puedo expulsar a un admin — pídeselo al dueño del grupo.' };
    return { ok: true, reason: null };
  }

  if (action === 'promote') {
    if (targetRole === 'admin' || targetRole === 'creator') {
      return { ok: false, reason: 'Ya es admin del grupo ✓' };
    }
    return { ok: true, reason: null };
  }

  if (action === 'demote') {
    if (targetRole === 'creator') return { ok: false, reason: '👑 Al dueño no se le quita el rol.' };
    if (targetRole !== 'admin') return { ok: false, reason: 'Ese miembro no es admin.' };
    return { ok: true, reason: null };
  }

  return { ok: false, reason: `Acción desconocida: ${action}` };
}

/** ¿El número entra en la lista de prefijos de auto-expulsión? */
export function matchesAutoKick(jid, prefixes) {
  if (!Array.isArray(prefixes) || !prefixes.length) return false;
  const n = normalizeNum(jid);
  return prefixes.some((p) => {
    const s = String(p).replace(/^\+/, '');
    return s.length > 0 && n.startsWith(s);
  });
}

/** Args de .autokick → { op: 'list'|'add'|'remove'|'off'|'help', prefix? } */
export function parseAutokick(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return { op: 'list' };
  if (['off', 'apagar', 'clear', 'quitar todo'].includes(t)) return { op: 'off' };
  const rm = t.match(/^(?:quitar|remove|del|-)\s*(\+?\d+)$/);
  if (rm) return { op: 'remove', prefix: rm[1].replace(/\D/g, '') };
  const add = t.match(/^(\+?\d+)$/);
  if (add) return { op: 'add', prefix: add[1].replace(/\D/g, '') };
  return { op: 'help' };
}
