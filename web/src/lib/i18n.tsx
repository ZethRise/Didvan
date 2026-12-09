import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Locale = "en" | "fa" | "ru" | "zh";

const DICTIONARIES: Record<Locale, Record<string, string>> = {
  en: {
    "nav.overview": "Overview",
    "nav.zurvan": "Zurvan Core",
    "nav.telemetry": "Telemetry & Logs",
    "nav.security": "Security & RBAC",
    "nav.panelSettings": "General & HTTPS",
    "nav.inbounds": "Inbounds",
    "nav.outbounds": "Outbounds",
    "nav.routing": "Routing & .zrs",
    "nav.users": "Clients",
    "nav.nodes": "Fleet Nodes",
    "nav.subscriptions": "Subscriptions",
    "nav.config": "Config IDE",
    "nav.operations": "Ops & Firewall",
    "nav.apiKeys": "API Key Settings",
    "nav.system": "System & Backups",
    "cmd.placeholder": "Jump to page, run Zurvan action, or switch language...",
    "auth.setup_title": "Initialize Didvan Control Plane",
    "auth.login_title": "Sign in to Didvan",
    "auth.username": "Username",
    "auth.password": "Password",
    "auth.totp": "2FA Code (if enabled)",
    "auth.submit_setup": "Create SuperAdmin",
    "auth.submit_login": "Sign In",
    "status.connected": "Live Stream",
    "status.reconnecting": "Reconnecting",
  },
  fa: {
    "nav.overview": "نمای کلی",
    "nav.zurvan": "هسته زروان",
    "nav.telemetry": "تله‌متری و لاگ‌ها",
    "nav.security": "امنیت و دسترسی",
    "nav.panelSettings": "تنظیمات عمومی و HTTPS",
    "nav.inbounds": "ورودی‌ها",
    "nav.outbounds": "خروجی‌ها",
    "nav.routing": "مسیریابی و .zrs",
    "nav.users": "کاربران و حجم",
    "nav.nodes": "نودها",
    "nav.subscriptions": "اشتراک‌ها",
    "nav.config": "ویرایشگر کانفیگ",
    "nav.operations": "عملیات و فایروال",
    "nav.apiKeys": "تنظیمات کلید API",
    "nav.system": "سیستم و بکاپ",
    "cmd.placeholder": "جستجو در صفحات یا اجرای دستور زروان...",
    "auth.setup_title": "راه‌اندازی اولیه پنل دیدوان",
    "auth.login_title": "ورود به دیدوان",
    "auth.username": "نام کاربری",
    "auth.password": "رمز عبور",
    "auth.totp": "کد تایید دو مرحله‌ای",
    "auth.submit_setup": "ساخت مدیر ارشد",
    "auth.submit_login": "ورود",
    "status.connected": "جریان زنده",
    "status.reconnecting": "اتصال مجدد",
  },
  ru: {
    "nav.overview": "Обзор",
    "nav.zurvan": "Ядро Zurvan",
    "nav.telemetry": "Телеметрия и логи",
    "nav.security": "Безопасность и RBAC",
    "nav.inbounds": "Входящие",
    "nav.outbounds": "Исходящие",
    "nav.routing": "Маршрутизация",
    "nav.users": "Пользователи",
    "nav.nodes": "Узлы",
    "nav.subscriptions": "Подписки",
    "nav.config": "Конфиг IDE",
    "nav.operations": "Операции и Файрвол",
    "nav.system": "Система и API",
    "cmd.placeholder": "Перейти на страницу или выполнить действие...",
    "auth.setup_title": "Инициализация Didvan",
    "auth.login_title": "Вход в Didvan",
    "auth.username": "Имя пользователя",
    "auth.password": "Пароль",
    "auth.totp": "Код 2FA",
    "auth.submit_setup": "Создать SuperAdmin",
    "auth.submit_login": "Войти",
    "status.connected": "В сети",
    "status.reconnecting": "Переподключение",
  },
  zh: {
    "nav.overview": "概览",
    "nav.zurvan": "Zurvan 核心",
    "nav.telemetry": "遥测与日志",
    "nav.security": "安全与权限",
    "nav.inbounds": "入站",
    "nav.outbounds": "出站",
    "nav.routing": "路由与 .zrs",
    "nav.users": "用户与配额",
    "nav.nodes": "节点集群",
    "nav.subscriptions": "订阅管理",
    "nav.config": "配置编辑器",
    "nav.operations": "运维与防火墙",
    "nav.system": "系统与 API",
    "cmd.placeholder": "跳转页面、执行 Zurvan 操作或切换语言...",
    "auth.setup_title": "初始化 Didvan 控制面板",
    "auth.login_title": "登录 Didvan",
    "auth.username": "用户名",
    "auth.password": "密码",
    "auth.totp": "两步验证码",
    "auth.submit_setup": "创建超级管理员",
    "auth.submit_login": "登录",
    "status.connected": "实时流",
    "status.reconnecting": "重连中",
  },
};

interface I18nContextValue {
  locale: Locale;
  dir: "ltr" | "rtl";
  setLocale: (locale: Locale) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const saved = localStorage.getItem("didvan_locale");
    if (saved === "en" || saved === "fa" || saved === "ru" || saved === "zh") {
      return saved;
    }
    return "en";
  });

  const dir: "ltr" | "rtl" = locale === "fa" ? "rtl" : "ltr";

  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = locale;
    localStorage.setItem("didvan_locale", locale);
  }, [dir, locale]);

  const setLocale = (next: Locale) => setLocaleState(next);
  const t = (key: string) => DICTIONARIES[locale][key] ?? DICTIONARIES.en[key] ?? key;

  return (
    <I18nContext.Provider value={{ locale, dir, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return ctx;
}
