// Formulir pendaftaran per langkah + simpan otomatis di perangkat.
// Dipakai oleh portal.js melalui window.portalSteps.
(function () {
  const LOCAL_PREFIX = 'psb-draft-';

  function createStepper(form) {
    const titles = Array.from(form.querySelectorAll(':scope > .form-section-title'));
    if (!titles.length) return null;

    // Kelompokkan setiap elemen formulir ke langkah sesuai judul bagian di atasnya.
    const steps = titles.map(title => ({
      title,
      label: title.textContent.replace(/^\s*\d+\s*/, '').trim(),
      elements: []
    }));
    let current = -1;
    Array.from(form.children).forEach(child => {
      if (child.classList.contains('form-section-title')) current += 1;
      if (current >= 0 && !child.classList.contains('portal-actions')) steps[current].elements.push(child);
    });
    const actions = form.querySelector(':scope > .portal-actions');

    // Bilah kemajuan di atas formulir.
    const progress = document.createElement('div');
    progress.className = 'full form-steps';
    progress.setAttribute('aria-label', 'Langkah pengisian formulir');
    progress.innerHTML = `
      <div class="form-steps__head"><strong class="form-steps__count"></strong><span class="form-steps__saved" role="status" aria-live="polite"></span></div>
      <div class="form-steps__bar"><span></span></div>
      <ol class="form-steps__list">${steps.map((step, index) => `<li><button type="button" data-step="${index}"><span>${index + 1}</span><em>${step.label}</em></button></li>`).join('')}</ol>`;
    form.insertBefore(progress, form.firstChild);

    // Tombol Kembali / Lanjut di bawah setiap langkah.
    const nav = document.createElement('div');
    nav.className = 'full form-steps__nav';
    nav.innerHTML = '<button class="btn btn--ghost" type="button" data-nav="prev">Kembali</button><button class="btn btn--primary" type="button" data-nav="next">Lanjut</button>';
    form.insertBefore(nav, actions || null);

    const countEl = progress.querySelector('.form-steps__count');
    const savedEl = progress.querySelector('.form-steps__saved');
    const barEl = progress.querySelector('.form-steps__bar span');
    const prevBtn = nav.querySelector('[data-nav="prev"]');
    const nextBtn = nav.querySelector('[data-nav="next"]');

    let active = 0;
    let enabled = false;
    let onStepSave = null;
    let storageKey = null;
    let saveTimer = null;

    function controlsOf(index) {
      return steps[index].elements.flatMap(el => (el.matches('input, select, textarea') ? [el] : Array.from(el.querySelectorAll('input, select, textarea'))));
    }
    function firstInvalidIn(index) {
      return controlsOf(index).find(control => !control.disabled && !control.checkValidity());
    }
    function render() {
      steps.forEach((step, index) => {
        const show = !enabled || index === active;
        [step.title, ...step.elements].forEach(el => el.classList.toggle('is-step-hidden', !show));
      });
      form.classList.toggle('is-stepped', enabled);
      progress.hidden = !enabled;
      nav.hidden = !enabled;
      if (actions) actions.classList.toggle('is-step-hidden', enabled && active !== steps.length - 1);
      if (!enabled) return;
      countEl.textContent = `Langkah ${active + 1} dari ${steps.length} · ${steps[active].label}`;
      barEl.style.width = `${((active + 1) / steps.length) * 100}%`;
      progress.querySelectorAll('[data-step]').forEach(button => {
        const index = Number(button.dataset.step);
        button.classList.toggle('is-current', index === active);
        button.classList.toggle('is-done', index < active);
        if (index === active) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
      });
      if (active === steps.length - 1) renderSummary();
      prevBtn.hidden = active === 0;
      nextBtn.hidden = active === steps.length - 1;
      nextBtn.textContent = active === steps.length - 2 ? 'Lanjut ke pernyataan' : 'Lanjut';
    }
    function goTo(index, { focus = true } = {}) {
      active = Math.max(0, Math.min(steps.length - 1, index));
      render();
      if (focus) {
        progress.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const first = controlsOf(active).find(control => !control.disabled && control.type !== 'hidden');
        if (first) setTimeout(() => first.focus({ preventScroll: true }), 250);
      }
    }
    function setSaved(text) { savedEl.textContent = text; }

    // Ringkasan isian sebelum pernyataan, agar wali bisa memeriksa ulang.
    const summary = document.createElement('div');
    summary.className = 'full form-summary';
    const lastStep = steps[steps.length - 1];
    lastStep.title.after(summary);
    lastStep.elements.unshift(summary);
    function fieldLabel(control) {
      const group = control.closest('fieldset');
      if (control.type === 'radio' && group) return group.querySelector('legend').textContent;
      const label = control.closest('label');
      return label ? (label.firstChild && label.firstChild.nodeType === 3 ? label.firstChild.textContent : label.textContent) : control.name;
    }
    function fieldValue(control) {
      if (control.tagName === 'SELECT') return control.value ? control.options[control.selectedIndex].text : '';
      if (control.type === 'date' && control.value) return new Date(`${control.value}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
      return control.value;
    }
    function renderSummary() {
      summary.innerHTML = '';
      const heading = document.createElement('p');
      heading.className = 'form-summary__intro';
      heading.textContent = 'Periksa kembali data berikut sebelum menyimpan. Ketuk "Ubah" untuk memperbaiki.';
      summary.appendChild(heading);
      steps.slice(0, -1).forEach((step, index) => {
        const block = document.createElement('section');
        block.className = 'form-summary__block';
        const head = document.createElement('div');
        head.className = 'form-summary__head';
        const title = document.createElement('strong');
        title.textContent = `${index + 1}. ${step.label}`;
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'form-summary__edit';
        edit.textContent = 'Ubah';
        edit.addEventListener('click', () => goTo(index));
        head.append(title, edit);
        const list = document.createElement('dl');
        const seen = new Set();
        controlsOf(index).forEach(control => {
          if (control.type === 'radio') {
            if (seen.has(control.name)) return;
            seen.add(control.name);
            const checked = form.querySelector(`input[name="${control.name}"]:checked`);
            control = checked || control;
            if (!checked) { appendRow(list, fieldLabel(control), ''); return; }
          }
          appendRow(list, fieldLabel(control), fieldValue(control));
        });
        block.append(head, list);
        summary.appendChild(block);
      });
    }
    function appendRow(list, label, value) {
      const dt = document.createElement('dt');
      dt.textContent = label.replace(/\s*\*\s*$/, '').trim();
      const dd = document.createElement('dd');
      dd.textContent = value && String(value).trim() ? value : '—';
      if (!dd.textContent || dd.textContent === '—') dd.classList.add('is-empty');
      list.append(dt, dd);
    }

    // Simpan otomatis di perangkat (localStorage) setiap ada perubahan.
    function collect() {
      const data = {};
      Array.from(form.elements).forEach(control => {
        if (!control.name || control.type === 'file') return;
        if (control.type === 'radio') { if (control.checked) data[control.name] = control.value; return; }
        data[control.name] = control.value;
      });
      return data;
    }
    function saveLocal() {
      if (!storageKey || !enabled) return;
      try {
        localStorage.setItem(storageKey, JSON.stringify({ savedAt: Date.now(), step: active, data: collect() }));
        setSaved('Tersimpan otomatis di perangkat ini');
      } catch (error) {
        setSaved('');
      }
    }
    form.addEventListener('input', () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveLocal, 600); });
    form.addEventListener('change', () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveLocal, 300); });

    nextBtn.addEventListener('click', async () => {
      const invalid = firstInvalidIn(active);
      if (invalid) { invalid.reportValidity(); return; }
      saveLocal();
      if (onStepSave) {
        try {
          const message = await onStepSave();
          if (message) setSaved(message);
        } catch (error) { /* simpan di perangkat tetap berlaku */ }
      }
      goTo(active + 1);
    });
    prevBtn.addEventListener('click', () => goTo(active - 1));
    progress.addEventListener('click', event => {
      const button = event.target.closest('[data-step]');
      if (!button) return;
      const target = Number(button.dataset.step);
      // Boleh mundur kapan saja; maju hanya bila langkah sebelumnya sudah lengkap.
      for (let index = active; index < target; index += 1) {
        const invalid = firstInvalidIn(index);
        if (invalid) { goTo(index, { focus: false }); invalid.reportValidity(); return; }
      }
      goTo(target);
    });

    return {
      setEnabled(value) { enabled = Boolean(value); render(); },
      setStepSaver(fn) { onStepSave = fn; },
      useStorage(userId) { storageKey = `${LOCAL_PREFIX}${userId}`; },
      loadLocal() {
        if (!storageKey) return null;
        try { return JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch (error) { return null; }
      },
      clearLocal() { if (storageKey) localStorage.removeItem(storageKey); },
      setSaved,
      goTo,
      // Dipanggil sebelum reportValidity(): buka langkah berisi isian yang belum valid.
      showFirstInvalid() {
        if (!enabled) return;
        for (let index = 0; index < steps.length; index += 1) {
          const invalid = firstInvalidIn(index);
          if (invalid) { goTo(index, { focus: false }); invalid.focus(); return; }
        }
      }
    };
  }

  window.createPortalSteps = createStepper;
}());
