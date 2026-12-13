/* =====================================================================
   APEX SECURITY & JSON-SAFE FETCH PATCH (NO OTP + HARDENED PASSWORDS)
   ===================================================================== */
(() => {
  const $ = s => document.querySelector(s);

  // 1. Safe JSON Response Wrapper — eliminates "Unexpected end of JSON input"
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const res = await nativeFetch(input, init);
    const url = typeof input === 'string' ? input : input?.url || '';
    if (!url.includes('/api/')) return res;

    const rawText = await res.text();
    let data = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = {
          error: res.ok
            ? 'Invalid response format from server.'
            : `Server error (${res.status}). Check Vercel deployment logs and DATABASE_URL.`
        };
      }
    } else if (!res.ok) {
      data = { error: `Empty response from server (HTTP ${res.status}). Verify backend deployment.` };
    } else {
      data = { ok: true };
    }

    return new Response(JSON.stringify(data), {
      status: res.status,
      statusText: res.statusText,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  // 2. Patch UI & Auth Forms to Remove OTP and Enforce Strong Password Rules
  function applyNoOtpPatch() {
    // Hide OTP login button and separator
    const goCode = $('#goCode');
    if (goCode) {
      if (goCode.previousElementSibling?.classList.contains('or')) {
        goCode.previousElementSibling.hidden = true;
      }
      goCode.hidden = true;
    }

    // Update password placeholders to reflect enhanced 10-char policy
    const spw = $('#spw');
    if (spw) spw.placeholder = 'Password (10+ chars, upper, lower, number & symbol)';

    // Convert "Forgot password?" into direct "Change password" (no OTP)
    const goForgot = $('#goForgot');
    if (goForgot) {
      goForgot.textContent = 'Change account password';
      goForgot.onclick = () => {
        $('#fLogin').hidden = true;
        $('#fNew').hidden = false;
        $('#fNew h1').textContent = 'Change your password';
        $('#fNew p').textContent = 'Verify your current password to set a new 10+ character password.';

        if (!$('#cpIdent')) {
          const idInput = document.createElement('input');
          idInput.id = 'cpIdent';
          idInput.placeholder = 'Email address or username';
          idInput.autocomplete = 'username';
          idInput.required = true;

          const curInput = document.createElement('input');
          curInput.id = 'cpCurPw';
          curInput.type = 'password';
          curInput.placeholder = 'Current password';
          curInput.autocomplete = 'current-password';
          curInput.required = true;

          const npwWrap = $('#npw').closest('.pw');
          $('#npw').placeholder = 'New password (10+ chars, upper, lower, number & symbol)';
          $('#fNew').insertBefore(idInput, npwWrap);
          $('#fNew').insertBefore(curInput, npwWrap);
        }
      };
    }

    // Override Signup Form: Direct submission without OTP step
    const fSignup = $('#fSignup');
    if (fSignup) {
      fSignup.onsubmit = async e => {
        e.preventDefault();
        const errEl = fSignup.querySelector('.err');
        const btn = fSignup.querySelector('.primary');
        errEl.textContent = '';
        btn.disabled = true;

        try {
          if (!$('#chkAge').checked) throw new Error('You must confirm you are 18 years or older.');
          const payload = {
            email: $('#email').value.trim().toLowerCase(),
            fullName: $('#sname').value.trim(),
            username: $('#suser').value.trim().toLowerCase(),
            password: $('#spw').value,
            isAdultConfirmed: true,
            marketingOptIn: $('#chkMkt').checked
          };

          const res = await fetch('/api/v1/auth/signup', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Signup failed.');
          location.reload();
        } catch (err) {
          errEl.textContent = err.message;
        } finally {
          btn.disabled = false;
        }
      };
    }

    // Override Change Password Form: Direct password rotation without OTP
    const fNew = $('#fNew');
    if (fNew) {
      fNew.onsubmit = async e => {
        e.preventDefault();
        const errEl = fNew.querySelector('.err');
        const btn = fNew.querySelector('.primary');
        errEl.textContent = '';
        btn.disabled = true;

        try {
          const res = await fetch('/api/v1/auth/change-password', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: $('#cpIdent').value.trim(),
              currentPassword: $('#cpCurPw').value,
              newPassword: $('#npw').value
            })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Password update failed.');
          location.href = data.redirectTo || '/';
        } catch (err) {
          errEl.textContent = err.message;
        } finally {
          btn.disabled = false;
        }
      };
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyNoOtpPatch);
  } else {
    applyNoOtpPatch();
  }
})();