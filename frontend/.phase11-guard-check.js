// frontend/src/components/common/RoleGuard.jsx
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

// frontend/src/api/adminClient.js
function getAdminToken() {
  return localStorage.getItem("talkready-token") || "";
}

// frontend/src/components/common/RoleGuard.jsx
function roleCacheKey(token) {
  let fingerprint = 2166136261;
  for (let index = 0; index < token.length; index++) {
    fingerprint = Math.imul(fingerprint ^ token.charCodeAt(index), 16777619);
  }
  return `talkready-role-${(fingerprint >>> 0).toString(36)}`;
}
function RoleGuard({ role, children }) {
  const navigate = useNavigate();
  const [authorized, setAuthorized] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const token = getAdminToken();
    if (!token) {
      navigate("/login", { replace: true });
      return () => controller.abort();
    }
    fetch("/api/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal
    }).then(async (response) => {
      let body;
      try {
        body = await response.json();
      } catch {
        throw new Error("Could not verify your account.");
      }
      if (!response.ok || body?.success === false) {
        const error2 = new Error(body?.error?.message || "Your session has expired.");
        error2.status = response.status;
        throw error2;
      }
      return body?.data?.user ?? body?.data ?? body?.user ?? body;
    }).then((user) => {
      if (controller.signal.aborted) return;
      if (user?.role) localStorage.setItem(roleCacheKey(token), user.role);
      if (user?.role !== role) {
        navigate(user?.role === "admin" ? "/admin/dashboard" : "/student/dashboard", { replace: true });
        return;
      }
      setAuthorized(true);
    }).catch((requestError) => {
      if (!controller.signal.aborted) {
        if (!requestError.status) {
          const cachedRole = localStorage.getItem(roleCacheKey(token));
          if (cachedRole === role) {
            setAuthorized(true);
            return;
          }
          if (cachedRole) {
            navigate(cachedRole === "admin" ? "/admin/dashboard" : "/student/dashboard", { replace: true });
            return;
          }
        }
        setError(requestError.message);
        navigate("/login", { replace: true });
      }
    });
    return () => controller.abort();
  }, [navigate, role]);
  if (error) {
    return /* @__PURE__ */ React.createElement("main", { className: "p-6 text-sm text-red-800", role: "alert" }, error);
  }
  if (!authorized) {
    return /* @__PURE__ */ React.createElement("main", { className: "p-6 text-sm text-slate-600", role: "status" }, "Verifying administrator access\u2026");
  }
  return children;
}
export {
  RoleGuard as default
};
