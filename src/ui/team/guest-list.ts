import { BUILDING } from '../../content/building';
import { GUIDE } from '../../content/team-guide';
import { TEAM } from '../../team/config';
import type { ClientMessage } from '../../team/protocol';
import { confirmDialog } from '../confirm';
import { h } from '../dom';
import { LOOK_INFO } from '../looks';
import type { TeamModel } from './model';
import { named } from './names';
import { openPersonCard } from './person-card';

/**
 * Who is in the building. Everybody can look, and see the card behind a name; whoever has opened it can also send somebody
 * out, which takes the list, a button behind the name, and a yes.
 */
export function openGuestList(model: TeamModel, send: (message: ClientMessage) => void): void {
  const dialog = h('dialog', { class: 'sheet', 'aria-label': 'Kişiler' });
  const list = h('ul', { class: 'guests' });
  let key = '';

  function draw(): void {
    const people = [...model.people.values()].filter((p) => !p.leaving);
    const next = JSON.stringify([people, model.host, model.id]);
    if (next === key) return;
    key = next;
    list.replaceChildren(...people.map((p) => {
      const what = [p.id === model.id ? 'sen' : '', p.id === model.host ? 'oyunu başlatır' : '', p.owner ? BUILDING.owner.label.toLocaleLowerCase('tr') : '', p.watch ? GUIDE.owl.mark : p.home === null ? '' : `${p.home + 1}. kat`, p.here ? '' : 'kahve molasında'].filter(Boolean).join(', ');
      const out = h('button', { type: 'button', class: 'gbtn gbtn--danger gbtn--small guests__out', 'aria-label': `${p.name}, odadan çıkar` }, 'Çıkar');
      const who = h('button', { type: 'button', class: 'guests__name', 'aria-haspopup': 'dialog' }, h('strong', {}, ...named(p)), ...(what ? [h('small', {}, what)] : []));
      who.addEventListener('click', () => {
        dialog.close();
        openPersonCard(p);
      });
      out.addEventListener('click', () => {
        dialog.close();
        confirmDialog({
          title: `${p.name} odadan çıkarılsın mı?`, text: 'Bu sekmeden geri dönemez. Oyun sürüyorsa katı bir kişi eksilir.',
          yes: 'Çıkar', no: 'Vazgeç', onYes: () => send({ t: 'kick', id: p.id }),
        });
      });
      return h('li', { style: `--tint: ${LOOK_INFO[p.look].color}` }, who,
        ...(model.isHost && p.id !== model.id && !p.owner && !p.bot ? [out] : []));
    }));
  }

  const close = h('button', { type: 'button', class: 'gbtn' }, 'Kapat');
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // People come and go while it is open.
  const timer = setInterval(draw, TEAM.stepMs * 4);
  dialog.addEventListener('close', () => {
    clearInterval(timer);
    dialog.remove();
  });
  draw();
  dialog.append(h('div', { class: 'sheet__body' }, h('h2', { class: 'sheet__title' }, 'Kişiler'), list, close));
  document.body.append(dialog);
  dialog.showModal();
  close.focus();
}
