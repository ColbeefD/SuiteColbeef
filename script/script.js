(function () {
  "use strict";

  function $(id) {
    return document.getElementById(id);
  }

  var screenEl = document.querySelector(".screen");
  var loginPanel = $("loginPanel");
  var loginForm = $("loginForm");
  var usernameInput = $("loginUsername");
  var passwordInput = $("loginPassword");
  var passwordToggle = $("loginPasswordToggle");
  var submitButton = $("loginSubmit");
  var errorEl = $("loginError");
  var changePasswordForm = $("changePasswordForm");
  var currentPasswordInput = $("currentPassword");
  var newPasswordInput = $("newPassword");
  var newPasswordConfirmationInput = $("newPasswordConfirmation");
  var changePasswordSubmit = $("changePasswordSubmit");
  var changePasswordError = $("changePasswordError");
  var nextUrl = screenEl ? screenEl.getAttribute("data-next-url") || "./site.html" : "./site.html";
  var minimumAnimation = new Promise(function (resolve) {
    window.setTimeout(resolve, 900);
  });

  function apiRequest(url, options) {
    return fetch(
      url,
      Object.assign(
        {
          credentials: "include",
          headers: { Accept: "application/json" },
        },
        options || {}
      )
    ).then(function (response) {
      return response
        .json()
        .catch(function () {
          return {};
        })
        .then(function (payload) {
          if (!response.ok) {
            var error = new Error(payload.error || payload.message || "No fue posible completar la solicitud.");
            error.status = response.status;
            error.payload = payload;
            throw error;
          }
          return payload;
        });
    });
  }

  function redirectToPortal() {
    window.location.replace(nextUrl);
  }

  function enterPortal() {
    var entrance = window.WorkColbeefEntrance;
    if (entrance && typeof entrance.play === "function") {
      entrance.play().then(redirectToPortal, redirectToPortal);
      return;
    }
    redirectToPortal();
  }

  function setError(message) {
    if (!errorEl) return;
    errorEl.textContent = message || "";
    errorEl.hidden = !message;
  }

  function showLogin(message) {
    if (!loginPanel) return;
    loginPanel.hidden = false;
    loginPanel.classList.add("is-visible");
    if (screenEl) screenEl.classList.add("login-ready");
    setError(message);
    if (usernameInput) usernameInput.focus();
  }

  function setSubmitting(submitting) {
    if (!submitButton) return;
    submitButton.disabled = submitting;
    submitButton.textContent = submitting ? "Verificando…" : "Ingresar";
  }

  function showChangePassword(currentPassword) {
    if (!loginPanel || !changePasswordForm) return;
    loginPanel.hidden = false;
    loginPanel.classList.add("is-visible", "loginPanel--change");
    document.body.classList.add("is-changing-password");
    if (screenEl) {
      screenEl.classList.add("login-ready", "is-changing-password");
    }
    if (loginForm) loginForm.hidden = true;
    var loginTitle = $("loginTitle");
    if (loginTitle) loginTitle.textContent = "Cambiar contraseña";
    var loginIntro = loginPanel.querySelector(":scope > p");
    if (loginIntro) loginIntro.hidden = true;
    changePasswordForm.hidden = false;
    if (currentPasswordInput && currentPassword) currentPasswordInput.value = currentPassword;
    (newPasswordInput || currentPasswordInput).focus();
    window.requestAnimationFrame(function () {
      loginPanel.scrollTop = 0;
      if (loginPanel.scrollIntoView) {
        loginPanel.scrollIntoView({ block: "center", inline: "nearest" });
      }
    });
  }

  function checkSession() {
    return apiRequest("/api/auth/session")
      .then(function (session) {
        return minimumAnimation.then(function () {
          if (session.authenticated) {
            if (session.user && session.user.must_change_password) {
              showChangePassword("");
              return;
            }
            redirectToPortal();
            return;
          }
          showLogin();
        });
      })
      .catch(function (error) {
        return minimumAnimation.then(function () {
          var message =
            error.status === 503
              ? "El acceso aún no ha sido configurado. Contacta a Desarrollo y Tecnología."
              : "No fue posible validar la sesión. Puedes intentar iniciar sesión.";
          showLogin(message);
        });
      });
  }

  function handleSubmit(event) {
    event.preventDefault();
    setError("");

    var username = usernameInput ? usernameInput.value.trim() : "";
    var password = passwordInput ? passwordInput.value : "";
    if (!username || !password) {
      setError("Ingresa tu usuario y contraseña.");
      (!username && usernameInput ? usernameInput : passwordInput).focus();
      return;
    }

    setSubmitting(true);
    apiRequest("/api/auth/login", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username: username, password: password }),
    })
      .then(function (session) {
        if (session.user && session.user.must_change_password) {
          showChangePassword(password);
          return;
        }
        enterPortal();
      })
      .catch(function (error) {
        var message =
          error.status === 401 || error.status === 422
            ? error.message || "Usuario o contraseña incorrectos."
            : "No fue posible iniciar sesión. Intenta nuevamente.";
        setError(message);
        if (passwordInput) {
          passwordInput.value = "";
          passwordInput.focus();
        }
      })
      .finally(function () {
        setSubmitting(false);
      });
  }

  function handleChangePassword(event) {
    event.preventDefault();
    var currentPassword = currentPasswordInput ? currentPasswordInput.value : "";
    var password = newPasswordInput ? newPasswordInput.value : "";
    var confirmation = newPasswordConfirmationInput ? newPasswordConfirmationInput.value : "";
    if (!currentPassword || !password || !confirmation) {
      changePasswordError.textContent = "Completa todos los campos.";
      changePasswordError.hidden = false;
      return;
    }
    if (password !== confirmation) {
      changePasswordError.textContent = "La confirmación no coincide.";
      changePasswordError.hidden = false;
      return;
    }
    changePasswordError.hidden = true;
    changePasswordSubmit.disabled = true;
    changePasswordSubmit.textContent = "Guardando…";
    apiRequest("/api/auth/change-password", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        current_password: currentPassword,
        password: password,
        password_confirmation: confirmation,
      }),
    })
      .then(enterPortal)
      .catch(function (error) {
        changePasswordError.textContent = error.message || "No fue posible cambiar la contraseña.";
        changePasswordError.hidden = false;
      })
      .finally(function () {
        changePasswordSubmit.disabled = false;
        changePasswordSubmit.textContent = "Cambiar contraseña";
      });
  }

  function togglePassword() {
    if (!passwordInput || !passwordToggle) return;
    var visible = passwordInput.type === "text";
    passwordInput.type = visible ? "password" : "text";
    passwordToggle.setAttribute("aria-pressed", String(!visible));
    passwordToggle.setAttribute("aria-label", visible ? "Mostrar contraseña" : "Ocultar contraseña");
    passwordToggle.title = visible ? "Mostrar contraseña" : "Ocultar contraseña";
  }

  function init() {
    if (loginForm) loginForm.addEventListener("submit", handleSubmit);
    if (changePasswordForm) changePasswordForm.addEventListener("submit", handleChangePassword);
    if (passwordToggle) passwordToggle.addEventListener("click", togglePassword);
    checkSession();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
