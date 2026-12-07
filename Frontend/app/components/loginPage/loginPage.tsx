import "~/styles/auth.css";
import { ArrowForwardSVG, passwordHideSVG, passwordShowSVG } from "~/constants";
import {
  useContext,
  useRef,
  useState,
  useLayoutEffect,
  useEffect,
  useCallback,
} from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { fetchFn } from "~/API";
import type { AuthFetchT } from "~/types";
import { changeElementClass, getStoredUser } from "~/functions";
import { CurrentNavContext } from "~/context";
import Loader from "../loaders/loader";
import MessagePopup from "../messagePopup/messagePopup";
import { LOGO, BRAND_NAME, MARKETING_WEBSITE_URL, LOGIN_BACKGROUND_IMAGE, SUPPORT_EMAIL } from "~/changeables";
import { useI18n } from "~/i18n";
import GoogleLoginButton from "./googleLoginButton";
import { saveSession } from "~/auth/session";
import { safeRedirect } from "~/auth/safeRedirect";
import { isTwoFactorChallenge, type LoginResult } from "~/auth/twoFactor";
import TwoFactorLoginForm from "./twoFactorLoginForm";

function LoginPage() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const redirect = safeRedirect(searchParams.get("redirect"));

  const [challenge, setChallenge] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isMessageActive, setIsMessageActive] = useState(false);
  const [popupState, setPopupState] = useState<{
    open: boolean;
    message: string;
    actionHref?: string;
    actionLabel?: string;
    autoCloseMs?: number;
  }>({
    open: false,
    message: "",
  });

  const email = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const rememberMeRef = useRef<HTMLInputElement>(null);
  const pageLoaderRef = useRef<HTMLDivElement>(null);
  const isLoggingRef = useRef(false);
  const isMessageActiveRef = useRef(false);

  const { setCurrentNav } = useContext(CurrentNavContext);
  const navigate = useNavigate();

  const myHeaders = new Headers();
  myHeaders.append("Content-Type", "application/json");

  useLayoutEffect(() => {
    const saved = localStorage.getItem("rememberMe");
    if (saved !== null) {
      const v = saved === "true";
      setRememberMe(v);
      if (rememberMeRef.current) rememberMeRef.current.checked = v;
    }

    if(getStoredUser())
      navigate("/");
    else
      changeElementClass({element: pageLoaderRef.current});
  }, []);

  const openMessagePopup = (text: string, isDone: boolean) => {
    isMessageActiveRef.current = true;
    setIsMessageActive(true);
    setPopupState({
      open: true,
      message: text,
      ...(isDone
        ? { actionHref: "/login", actionLabel: t("login") }
        : { autoCloseMs: 2000 }),
    });
  };

  const closeMessagePopup = useCallback(() => {
    setPopupState((prev) => ({ ...prev, open: false }));
  }, []);

  const handleMessageClosed = useCallback(() => {
    isMessageActiveRef.current = false;
    setIsMessageActive(false);
  }, []);

  useEffect(() => {
    if (searchParams.get("password_reset") === "success") {
      isMessageActiveRef.current = true;
      setIsMessageActive(true);
      setPopupState({ open: true, message: t("passwordChanged"), autoCloseMs: 5000 });
      window.history.replaceState(null, "", "/login");
    }
  }, [searchParams, t]);

  const setLoggedToken = (res: AuthFetchT) => {
    if (res.token && res.user) {
        const isRemember =
          rememberMeRef.current?.checked ?? rememberMe;

        saveSession(res, isRemember);

        localStorage.autoplay = "true";
        setCurrentNav(0);
        window.location.replace(redirect);
      }
  }

  const handleSubmit = () => {
    if (isLoggingRef.current || isMessageActiveRef.current) return;
    if (!email.current?.value || !password.current?.value) {
      openMessagePopup(t("pleaseEnterEmailPassword"), false);
      return;
    }

    if(password.current?.value?.length < 8){
      openMessagePopup(t("passwordIncorrect"), false);
      return;
    }

    isLoggingRef.current = true;
    setIsLoading(true);
    changeElementClass({ element: pageLoaderRef.current, show: true });

    const raw = JSON.stringify({
      email: email.current.value,
      password: password.current.value,
    });

    const requestOptions: RequestInit = {
      method: "POST",
      headers: myHeaders,
      body: raw,
    };

    fetchFn<LoginResult>({
      route: "api/auth/login",
      options: requestOptions,
    })
    .then((res) => {
      if (isTwoFactorChallenge(res)) {
        setChallenge(res.twoFactorToken);
        if (password.current) password.current.value = "";
        setIsLoading(false);
        changeElementClass({ element: pageLoaderRef.current });
        return;
      }
      if (!res || res.success !== true || !("token" in res) || !res.token || !res.user) throw new Error("Missing session");
      setLoggedToken(res);
    })
    .catch((err) => {
      setIsLoading(false);
      changeElementClass({ element: pageLoaderRef.current });
      openMessagePopup(t(err.status === 401 ? "passwordIncorrect" : "twoFactorFailed"), false);
    })
    .finally(() => {
      isLoggingRef.current = false;
    })
  };

  const handleEnterKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const shouldGoToPassword = e.currentTarget === email.current && !password.current?.value;

    if(e.key === "Tab" && shouldGoToPassword){
      e.preventDefault();
      password.current?.focus();
      return;
    }

    if (e.key !== "Enter") return;

    e.preventDefault();

    if (e.repeat) return;

    if (shouldGoToPassword){
      password.current?.focus();
      return;
    }

      handleSubmit();      
  };

  return (
    <main className="login max-w-full!">
      <div>
        <div className="background">
          <img className="w-full h-full" src={LOGIN_BACKGROUND_IMAGE} alt="" />
        </div>
        
        <Link to="/" className="logoDiv flex gap-5 items-center cursor-pointer hover:opacity-80 transition-opacity">
            <img
              src={LOGO}
              alt={BRAND_NAME + " Logo"}
              className="w-10 h-10 object-contain shrink-0"
            />
            <span className="p-0">
                <h3 className="font-medium text-[1.3rem] max-[500px]:text-[1.2rem] -mb-1.25 text-(--text1)">{BRAND_NAME}</h3>
                <p className="font-medium text-sm text-(--text2)">{t("appName")}</p>
            </span>
        </Link>

        <div className="holder">
          <div className="form">
            {challenge ? <TwoFactorLoginForm challenge={challenge} onComplete={setLoggedToken} onBack={() => { setChallenge(null); setIsLoading(false); }} /> : <>
            <h1 className="mb-2 text-[1.8rem] text-(--text1) font-bold tracking-[.1rem]">
              {t("login")}
            </h1>

            <div>
              <span>{t("emailAddress")}</span>
              <input
                ref={email}
                className="mt-2 text-(--text1)"
                type="email"
                placeholder="example@gmail.com"
                onKeyDown={handleEnterKey}
              />
            </div>

            <div>
              <span>
                <p>{t("password")}</p>

                <Link
                  to="/forgot-password"
                  className="button text-[.95rem] text-(--accentOrange) leading-4 text-right max-[420px]:text-[.9rem]"
                >
                  {t("forgotPassword")}
                </Link>
              </span>
              <span className="passwordInput mt-2!">
                <input
                  ref={password}
                  className="text-(--text1)"
                  type={showPassword ? "text" : "password"}
                  placeholder={t("password")}
                  onKeyDown={handleEnterKey}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword
                    ? passwordHideSVG
                    : passwordShowSVG}
                </button>
              </span>
            </div>

            <span className="mt-2 max-[420px]:w-full max-[420px]:gap-3">
              <span className="flex items-center gap-2">
                <input
                  ref={rememberMeRef}
                  className="appearance-none rounded-[6px]! p-2.25! border-2 cursor-pointer checked:bg-(--accentOrange)! transition-colors relative
                  checked:after:content-['✓'] checked:after:absolute checked:after:text-(--text1)
                  checked:after:text-sm checked:after:left-1/2 checked:after:top-1/2
                  checked:after:-translate-x-1/2 checked:after:-translate-y-1/2 max-[420px]:p-2! max-[420px]:rounded-md!"
                  type="checkbox"
                  id="rememberMe"
                  defaultChecked={rememberMe}
                  onChange={(e) =>
                    setRememberMe(e.target.checked)
                  }
                />
                <label
                  htmlFor="rememberMe"
                  className="opacity-60 font-medium text-[.95rem] cursor-pointer leading-4 max-[420px]:text-[.8rem]"
                >
                  {t("rememberMe")}
                </label>
              </span>
            </span>

            <button
              type="button"
              disabled={isLoading || isMessageActive}
              onClick={handleSubmit}
              className={`button w-full bg-(--accentOrange) text-(--text1) rounded-[12px] py-3 font-semibold mt-12 max-[500px]:mt-6 ${
                isLoading || isMessageActive
                  ? "opacity-60 cursor-not-allowed"
                  : ""
              }`}
            >
              {isLoading
                ? t("loggingIn")
                : <span className="loginButton">
                  <p>{t("logIn")}</p>
                  {ArrowForwardSVG}
                </span>
              }
            </button>

            <GoogleLoginButton props={{disabled: isLoading || isMessageActive, rememberMe: rememberMe, redirect}} />

            <span className="flex items-center justify-center flex-wrap mt-1 gap-1 text-[.925rem]">
              <p className="font-medium text-(--text2) max-[420px]:text-[0.8rem]!">
                {t("dontHaveAccount")}
              </p>
              <Link
                to={`/register${
                  redirect ? `?redirect=${encodeURIComponent(redirect)}` : ""
                }`}
                className="button text-(--accentOrange) font-medium"
              >
                {t("registerHere")}
              </Link>
            </span>
            </>}
          </div>
        </div>

        <span className="links mx-auto mb-auto w-fit weakText text-[.85rem] text-center max-w-[calc(100vw-60px)] max-[550px]:text-[.75rem]">
          <span>
              <a href={`mailto:${SUPPORT_EMAIL}`}>
                {t("support")}
              </a>
              ·
              <Link
                to="/termsOfUse"
              >
                {t("footerTerms")}
              </Link>
              ·
              <Link
                to="/privacyPolicy"
              >
                {t("footerPrivacy")}
              </Link>
          </span>

          <Link className="logo" to={MARKETING_WEBSITE_URL} target="_blank">{t("footerPoweredBy")}&nbsp;<img loading="lazy" src={LOGO} alt={BRAND_NAME + " Logo"} /></Link>
        </span>
      </div>

      <MessagePopup
        open={popupState.open}
        message={popupState.message}
        actionHref={popupState.actionHref}
        actionLabel={popupState.actionLabel}
        autoCloseMs={popupState.autoCloseMs}
        onClose={closeMessagePopup}
        onAfterClose={handleMessageClosed}
      />

      <Loader
        ref={pageLoaderRef}
        classes="pageLoader show"
      />
    </main>
  );
}

export default LoginPage;
