// Fixed fallback colors keep white initials readable in both app themes.
export const AVATAR_COLORS = ['#0969DA', '#6D4DB3', '#18745C', '#A44350', '#896028', '#356D86'] as const;

export function avatarColor(name: string): string {
  let hash = 0;
  for (const character of name.trim().toLocaleLowerCase()) {
    hash = (Math.imul(hash, 31) + character.codePointAt(0)!) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function avatarInitials(name: string): string {
  return name.trim().split(/\s+/)
    .map((part) => part.match(/[\p{L}\p{N}]/u)?.[0])
    .filter(Boolean).slice(0, 2).join('').toLocaleUpperCase() || 'P';
}

export function conversationDisplayName(item: {
  display_name: string; username: string | null; kind: 'direct' | 'group';
}): string {
  const name = item.display_name.trim();
  if (item.kind === 'direct' && (!name || name.toLowerCase() === 'pulsechat user') && item.username?.trim()) {
    return `@${item.username.trim().replace(/^@/, '')}`;
  }
  return name || (item.kind === 'group' ? 'Group conversation' : 'PulseChat User');
}
