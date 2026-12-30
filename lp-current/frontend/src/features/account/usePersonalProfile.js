import { computed, onScopeDispose, reactive, ref, toValue, watch } from "vue";

/** Own-account editing. Dependencies stay injectable; credentials never enter shared state. */
export function usePersonalProfile({
  currentUser,
  updateOwnProfile,
  personalEmail,
  changeOwnPassword,
  saveStoredUser,
  onUserUpdated,
  showSuccess,
  t
}) {
  const personalProfileOpen = ref(false);
  const personalProfileSaving = ref(false);
  const personalProfileError = ref("");
  const supportsEmail = typeof personalEmail === "function";
  const personalProfileForm = reactive({ displayName: "", ...(supportsEmail ? {email:""} : {}) });
  const emailReady = ref(false);
  let previousEmail = "";
  const personalPasswordSaving = ref(false);
  const personalPasswordError = ref("");
  const personalPasswordSuccess = ref("");
  const personalPasswordForm = reactive({
    currentPassword: "",
    newPassword: "",
    confirmPassword: ""
  });
  const busy = computed(() => personalProfileSaving.value || personalPasswordSaving.value);
  const identity = computed(() => {
    const user = toValue(currentUser);
    return user ? JSON.stringify([user.id, user.username, user.role]) : "";
  });
  let disposed = false;
  let sessionVersion = 0;

  function clearPassword() {
    Object.assign(personalPasswordForm, {
      currentPassword: "",
      newPassword: "",
      confirmPassword: ""
    });
  }
  function resetForm() {
    personalProfileForm.displayName = "";
    if (supportsEmail) personalProfileForm.email = "";
    emailReady.value = false;
    previousEmail = "";
    personalProfileError.value = "";
    clearPassword();
    personalPasswordError.value = "";
    personalPasswordSuccess.value = "";
  }
  function invalidate() {
    sessionVersion++;
    resetForm();
    personalProfileSaving.value = false;
    personalPasswordSaving.value = false;
  }
  watch(
    identity,
    () => {
      personalProfileOpen.value = false;
      invalidate();
    },
    { flush: "sync" }
  );
  watch(
    personalProfileOpen,
    (open) => {
      if (!open) invalidate();
    },
    { flush: "sync" }
  );

  function openPersonalProfile(loadEmail = true) {
    if (disposed || busy.value || !identity.value) return false;
    // Repeated menu clicks must preserve unsaved edits in the existing dialog.
    if (personalProfileOpen.value) return true;
    sessionVersion++;
    resetForm();
    personalProfileForm.displayName = toValue(currentUser)?.displayName || "";
    personalProfileOpen.value = true;
    if (supportsEmail && loadEmail) {
      const version = sessionVersion, owner = identity.value;
      personalEmail().then(email => {
        if (!validResponse(version, owner)) return;
        previousEmail = personalProfileForm.email = email;
        emailReady.value = true;
      }).catch(() => {
        if (validResponse(version, owner)) personalProfileError.value = t("portal.personalEmailLoadError");
      });
    }
    return true;
  }
  function closePersonalProfile() {
    if (busy.value) return false;
    personalProfileOpen.value = false;
    resetForm();
    return true;
  }
  function beforeClose(done) {
    if (closePersonalProfile()) done();
  }
  const canSubmit = () =>
    !disposed && personalProfileOpen.value && Boolean(identity.value) && !busy.value;
  const validResponse = (version, userIdentity) =>
    !disposed &&
    personalProfileOpen.value &&
    version === sessionVersion &&
    identity.value === userIdentity;

  async function savePersonalProfile() {
    if (!canSubmit() || (supportsEmail && !emailReady.value)) return false;
    const nextName = personalProfileForm.displayName.trim();
    personalProfileError.value = "";
    const current = toValue(currentUser);
    const rename = !supportsEmail || nextName !== current?.displayName;
    const email = supportsEmail ? personalProfileForm.email.trim() : "";
    if (supportsEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) {
      personalProfileError.value = t("portal.personalEmailError");
      return false;
    }
    if (rename && (nextName.length < 1 || nextName.length > 80)) {
      personalProfileError.value = t("portal.displayNameRule");
      return false;
    }
    const version = sessionVersion;
    const userIdentity = identity.value;
    personalProfileSaving.value = true;
    let emailSaved = false;
    try {
      if (supportsEmail && previousEmail !== email) {
        const saved = await personalEmail(email, previousEmail);
        if (!validResponse(version, userIdentity)) return false;
        previousEmail = personalProfileForm.email = saved;
        emailSaved = true;
      }
      if (rename) {
        const user = await updateOwnProfile(nextName);
        if (!validResponse(version, userIdentity)) return false;
        saveStoredUser(user);
        onUserUpdated(user);
      }
      if (!validResponse(version, userIdentity)) return false;
      personalProfileOpen.value = false;
      showSuccess("portal.profileSaved");
      return true;
    } catch (error) {
      if (validResponse(version, userIdentity)) {
        personalProfileError.value = emailSaved ? t("portal.partialProfile") : error?.message || t("portal.profileSaveFailed");
      }
      return false;
    } finally {
      if (version === sessionVersion && !disposed) personalProfileSaving.value = false;
    }
  }

  async function savePersonalPassword() {
    if (!canSubmit()) return false;
    const { currentPassword, newPassword, confirmPassword } = personalPasswordForm;
    personalPasswordError.value = "";
    personalPasswordSuccess.value = "";
    if (!currentPassword || !newPassword || !confirmPassword) {
      personalPasswordError.value = t("portal.passwordFieldsRequired");
      return false;
    }
    if (newPassword !== confirmPassword) {
      personalPasswordError.value = t("portal.passwordMismatch");
      return false;
    }
    if (newPassword.length < 6 || newPassword.length > 128 || !/\S/.test(newPassword)) {
      personalPasswordError.value = t("portal.passwordRule");
      return false;
    }
    const version = sessionVersion;
    const userIdentity = identity.value;
    personalPasswordSaving.value = true;
    try {
      await changeOwnPassword(currentPassword, newPassword);
      if (!validResponse(version, userIdentity)) return false;
      clearPassword();
      personalPasswordSuccess.value = t("portal.passwordChanged");
      return true;
    } catch (error) {
      if (validResponse(version, userIdentity)) {
        personalPasswordError.value = error?.message || t("portal.passwordChangeFailed");
      }
      return false;
    } finally {
      if (version === sessionVersion && !disposed) personalPasswordSaving.value = false;
    }
  }
  onScopeDispose(() => {
    disposed = true;
    personalProfileOpen.value = false;
    invalidate();
  });
  return {
    supportsEmail,
    emailReady,
    personalProfileOpen,
    personalProfileSaving,
    personalProfileError,
    personalProfileForm,
    personalPasswordSaving,
    personalPasswordError,
    personalPasswordSuccess,
    personalPasswordForm,
    busy,
    openPersonalProfile,
    closePersonalProfile,
    beforeClose,
    savePersonalProfile,
    savePersonalPassword
  };
}
