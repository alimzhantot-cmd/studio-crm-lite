import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
import { DialogHost, confirmDialog } from './components/Dialogs'
import '@fontsource-variable/inter/opsz.css'
import './index.css'

// Числовые поля: при входе выделяем содержимое, чтобы «0» заменялся первой же цифрой
document.addEventListener('focusin', (e) => {
  const t = e.target as HTMLInputElement
  if (t && t.tagName === 'INPUT' && t.type === 'number') t.select()
})

// Попапы: клик по тёмному фону вне окна закрывает его (как кнопка закрытия / «Отмена»).
// Нужно, чтобы и нажатие, и отпускание были на фоне — иначе выделение текста мышью, вышедшее за край окна, закрыло бы форму.
const isOverlay = (t: EventTarget | null): t is HTMLElement =>
  t instanceof HTMLElement && t.classList.contains('fixed') && t.classList.contains('inset-0') && /bg-black/.test(t.className);
// Формы в окнах: на первом вводе помечаем форму как изменённую (data-dirty), чтобы клик по фону не терял введённое молча.
// Пометка живёт на самом элементе формы и исчезает вместе с ним, когда окно закрывается.
const markDirty = (e: Event) => {
  const t = e.target as (HTMLElement & { form?: HTMLFormElement | null }) | null;
  if (!t || !(t instanceof HTMLElement)) return;
  const form = t.form || t.closest('form');
  if (form && form.closest('.fixed.inset-0')) form.dataset.dirty = '1';
};
document.addEventListener('input', markDirty, true);
document.addEventListener('change', markDirty, true);

let downOnOverlay = false;
document.addEventListener('mousedown', (e) => { downOnOverlay = isOverlay(e.target); }, true);
document.addEventListener('click', (e) => {
  const overlay = e.target;
  if (!downOnOverlay || !isOverlay(overlay)) return;
  downOnOverlay = false;
  if (overlay.dataset.keepOpen) return; // свои окна (диалоги, вход) сами решают, закрываться ли
  const buttons = Array.from(overlay.querySelectorAll('button'));
  const closer =
    buttons.find(b => /закрыть/i.test(b.title || '') && !/список/i.test(b.title || '')) ||
    buttons.find(b => b.querySelector('svg.lucide-x')) ||
    buttons.find(b => /^(Отмена|Закрыть|Отменить)$/i.test((b.textContent || '').trim()));
  if (!closer) return;
  if (overlay.querySelector('form[data-dirty]')) {
    confirmDialog('Закрыть без сохранения? Введённые данные пропадут.', { title: 'Есть несохранённые изменения', okLabel: 'Закрыть' })
      .then(ok => { if (ok && closer.isConnected) closer.click(); });
    return;
  }
  closer.click();
}, true);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <DialogHost />
  </React.StrictMode>,
)
