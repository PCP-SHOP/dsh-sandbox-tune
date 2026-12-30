/**
 * dsh-sandbox-tune — 浏览器半身。
 *
 * 手写 ModuleLoader bundle：无构建步骤，只依赖 shell 已提供的 react。
 * 贡献一个设置页 section（`settings.section`，id `sandbox-tune`），
 * 用来可视化编辑两个 profile 行的 config：
 *   - `sandbox-tune-bash`     （执行器：mode / cacheRoot / presets / enabled）
 *   - `sandbox-tune-provider` （provider：autoDetect / sandboxRoots / enabled）
 *
 * 为什么不用官方的 `plugins.item` 卡片：那个分组只列官方包清单里的插件，
 * 第三方包进不去。`settings.section` 是任何插件都能注册的通用设置页入口。
 *
 * 写配置走 `remote.settings.update(ns, patch, revision)`，ns 就是 profile 行的
 * id —— Host 的 `settings.describe` 把每个 loader 行按 `entry.options.id`
 * 投影成一个命名空间（见 dsh-settings 的 describe 实现）。
 *
 * 前提：Host 侧这些字段必须标了 `.volatile()`，否则不会出现在 settings 文档里。
 *
 * 颜色全部取自主题变量，明暗主题切换无需额外处理。
 */
window.__ModuleLoader__.load({
  id: 'dsh-sandbox-tune',
  factory: require => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const { createElement: h, useState, useEffect, useCallback, useRef } = React
    // 官方 UI 基座：Modal 自带 portal / 焦点陷阱 / Escape / 遮罩 / aria。
    // 它在共享模块表里，直接 require 即可，不需要写进 dsh.client.external。
    const { Modal } = require('@deepseek-ai/dsh-client-ui-primitives')

    /** 本地化命名空间：ctx.locale.register 与插槽的 locale 声明共用。 */
    const NS = 'sandbox-tune'

    /** 字典：zh 为源语言，en 为基线，ru 为俄语。 */
    const DICT = {
      "zh": {
        "section.label": "沙箱调优",
        "section.subtitle": "让开发工具在沙箱内正常工作的同时，减少重复的提权审批弹窗。",
        "section.cache": "缓存：redirect 把纯缓存重定向到临时目录（任何平台可用）；in-place 保持路径不变，把真实缓存目录授权为可写（需 Seatbelt / bwrap，与普通终端共用缓存）。",
        "section.dirs": "可写目录：把 ~/.config 等用户级目录加入白名单，解决「工具必须写工作区外配置」的弹窗。",
        "section.approve": "命令授权：按规则自动批准沙箱升权。默认关闭，开启前请先看清风险提示。",
        "section.scopeBadge": "全局",
        "section.scopeNote": "本页修改的是全局配置，对所有会话生效。想只改当前会话，请用会话标题右侧的「沙箱调优」按钮，或输入 {cmd}。",
        "card.noSettings": "当前 Host 未提供 settings 服务，无法读写配置。",
        "card.nsMissing": "Host 未暴露命名空间 {ns}。请确认插件已启用，且配置字段标了 volatile。",
        "card.saved": "已保存并生效。",
        "card.loading": "读取中…",
        "card.saving": "保存中…",
        "card.save": "保存",
        "card.reload": "重新读取",
        "exec.title": "执行器（sandbox-tune-bash）",
        "exec.desc": "决定缓存写到哪里。mode 为 in-place 时不再注入任何缓存变量，改由下方 provider 授权。",
        "exec.enabled": "启用",
        "exec.enabledHint": "关闭后完全退化为原生执行器，缓存行为不受本插件影响。",
        "exec.mode": "模式",
        "exec.modeInPlaceHint": "当前：in-place —— 缓存路径保持原样，由 provider 授权。后端不支持时自动回退为 redirect。",
        "exec.modeRedirectHint": "当前：redirect —— 纯缓存写到临时目录，重启后首次编译会冷启动。",
        "exec.modeRedirect": "redirect（重定向）",
        "exec.modeInPlace": "in-place（原地授权）",
        "exec.cacheRoot": "缓存根目录（仅 redirect 模式）",
        "exec.cacheRootPlaceholder": "留空则使用 $TMPDIR/dsh",
        "exec.cacheRootHint": "留空 → $TMPDIR/dsh。填工作区内路径（如 .dsh/cache）可让缓存重启不丢。",
        "exec.presets": "启用的工具预设",
        "exec.presetsHint": "go 的 GOCACHE、npm 的 NPM_CONFIG_CACHE 等纯缓存会被重定向；依赖仓库永不重定向。",
        "exec.approve": "命令授权（自动批准升权）",
        "exec.approveOffHint": "当前：off —— 每次升权都弹窗确认。",
        "exec.approveExactHint": "当前：exact —— 命令必须与规则逐字符相同才放行。最安全，但命中率低。",
        "exec.approveSafeHint": "当前：safe-args —— 命令以规则开头且不含 shell 组合构造时放行。",
        "exec.approveOff": "off（关闭）",
        "exec.approveExact": "exact（精确匹配）",
        "exec.approveSafe": "safe-args（安全参数）",
        "exec.cmdPlaceholder": "输入后回车添加，如 go build",
        "exec.cmdHintExact": "每条规则是一条完整命令，逐字符比较。",
        "exec.cmdHintSafe": "每条规则是一个命令词（如 go build）。用 && || ; | 连接的多条命令，每段都必须在规则里才放行；重定向 > < 与命令替换 ` $() 一律不放行。",
        "exec.warn": "自动放行的是 danger-full-access 升权：放行后整条命令不受文件沙箱限制。请只把确实安全、且你不会拼接其他操作的命令加进来。每次自动放行都会写日志。",
        "prov.title": "沙箱 provider（sandbox-tune-provider）",
        "prov.desc": "把真实缓存目录追加进沙箱可写白名单。仅在 mode 为 in-place 时起作用。",
        "prov.enabled": "启用",
        "prov.enabledHint": "关闭后不修改沙箱边界。",
        "prov.autoDetect": "自动探测路径",
        "prov.autoDetectHint": "跑 go env / npm config get cache 等只读命令，拿到真实缓存位置。建议开启。",
        "prov.presets": "探测哪些工具",
        "prov.presetsHint": "go 会探测 GOCACHE 与 GOMODCACHE；cargo 探测 CARGO_HOME。",
        "prov.userDirs": "用户级目录（默认全不授权）",
        "prov.userDirsHint": "沙箱只允许写「工作区 + /tmp + 临时目录」，所以开发工具写 ~/.config 等会被拒、触发弹窗。勾选后把这些目录加入可写白名单 —— 命令仍在沙箱内，不会整条提权到完全访问。",
        "prov.riskPrefix": "风险：",
        "prov.rootsPlaceholder": "绝对路径，如 /tmp",
        "prov.warn": "注意：授权是整目录可写。授权模块缓存意味着沙箱内进程可以修改它，请自行权衡。",
        "dirs.userConfig.benefit": "各类 CLI 的配置目录（opencode、gh 等），最常见的弹窗来源。",
        "dirs.userConfig.risk": "沙箱内进程可读写你的所有 CLI 配置。",
        "dirs.userCache.benefit": "通用缓存目录，npm / pip / bun 等都会用到。",
        "dirs.userCache.risk": "风险较低：缓存丢了只是变慢，但内容可被篡改。",
        "dirs.userData.benefit": "应用数据目录，含部分工具的状态与会话数据。",
        "dirs.userData.risk": "沙箱内进程可修改应用数据，包括数据库。",
        "dirs.userState.benefit": "应用运行状态与日志目录。",
        "dirs.userState.risk": "风险较低：主要是日志与状态。",
        "list.empty": "暂无条目",
        "list.add": "添加",
        "list.remove": "移除 {item}",
        "list.placeholder": "输入后回车添加",
        "field.mode": "模式",
        "field.enabled": "启用",
        "field.cacheRoot": "缓存根目录",
        "field.presets": "工具预设",
        "field.userDirs": "用户级目录",
        "field.sandboxRoots": "额外授权目录",
        "field.env": "额外环境变量",
        "field.autoDetect": "自动探测路径",
        "field.cacheRootPlaceholder": "留空 → $TMPDIR/dsh",
        "field.sandboxRootsPlaceholder": "绝对路径，如 /tmp",
        "sess.notReady": "当前会话尚未就绪",
        "sess.noCommand": "Host 未提供 /sandbox-tune 命令",
        "sess.submitted": "已提交",
        "sess.buttonTitle": "本会话的沙箱调优设置",
        "sess.button": "沙箱调优",
        "sess.modalTitle": "沙箱调优 · 本会话",
        "sess.close": "关闭",
        "sess.description": "只影响当前会话。列表字段（预设 / 目录 / 环境变量）会叠加到全局之上，不会替换；标量字段（模式 / 缓存目录）会替换全局值。清除后回到全局。界面显示的是本浏览器最近一次设置的值，重启 DSH 后覆盖会失效 —— 以「查看当前」打印的结果为准。",
        "sess.viewCurrent": "查看当前",
        "sess.clearOverrides": "清除覆盖",
        "sess.override": "本会话",
        "sess.inherited": "继承",
        "sess.on": "开",
        "sess.off": "关",
        "sess.expand": "展开 {count} 项",
        "sess.collapse": "收起",
        "sess.globalOnlyBadge": "仅全局",
        "sess.globalOnlyNote": "命令授权（autoApproveMode / 规则）不支持按会话设置：它放宽的是完全访问权限，必须显式开启。"
      },
      "en": {
        "section.label": "Sandbox Tune",
        "section.subtitle": "Keep dev tools working inside the sandbox while cutting repeated escalation prompts.",
        "section.cache": "Cache: redirect sends pure caches to a temp directory (works on any platform); in-place keeps paths unchanged and grants the real cache directories write access (needs Seatbelt / bwrap, shares caches with your terminal).",
        "section.dirs": "Writable dirs: allowlist user-level directories such as ~/.config — fixes the “tool must write config outside the workspace” prompts.",
        "section.approve": "Command approval: auto-approve sandbox escalation by rule. Off by default — read the risk note before enabling.",
        "section.scopeBadge": "Global",
        "section.scopeNote": "This page edits the global configuration and applies to all sessions. To change only the current session, use the “Sandbox Tune” button next to the session title, or type {cmd}.",
        "card.noSettings": "This host does not provide the settings service; cannot read or write configuration.",
        "card.nsMissing": "The host does not expose namespace {ns}. Make sure the plugin is enabled and its config fields are marked volatile.",
        "card.saved": "Saved and applied.",
        "card.loading": "Loading…",
        "card.saving": "Saving…",
        "card.save": "Save",
        "card.reload": "Reload",
        "exec.title": "Executor (sandbox-tune-bash)",
        "exec.desc": "Decides where caches are written. With mode in-place no cache variables are injected; the provider below grants access instead.",
        "exec.enabled": "Enabled",
        "exec.enabledHint": "When off, this falls back entirely to the native executor; cache behaviour is unaffected.",
        "exec.mode": "Mode",
        "exec.modeInPlaceHint": "Current: in-place — cache paths stay as they are; the provider grants access. Falls back to redirect automatically when the backend does not support it.",
        "exec.modeRedirectHint": "Current: redirect — pure caches go to a temp directory; the first build after a restart starts cold.",
        "exec.modeRedirect": "redirect (relocate)",
        "exec.modeInPlace": "in-place (grant in place)",
        "exec.cacheRoot": "Cache root (redirect mode only)",
        "exec.cacheRootPlaceholder": "Empty = $TMPDIR/dsh",
        "exec.cacheRootHint": "Empty → $TMPDIR/dsh. A path inside the workspace (e.g. .dsh/cache) survives restarts.",
        "exec.presets": "Enabled tool presets",
        "exec.presetsHint": "Pure caches such as go GOCACHE and npm NPM_CONFIG_CACHE are redirected; dependency stores are never redirected.",
        "exec.approve": "Command approval (auto-approve escalation)",
        "exec.approveOffHint": "Current: off — every escalation asks for confirmation.",
        "exec.approveExactHint": "Current: exact — the command must match a rule character-for-character. Safest, but rarely matches.",
        "exec.approveSafeHint": "Current: safe-args — a command that starts with a rule and contains no shell composition is allowed.",
        "exec.approveOff": "off (disabled)",
        "exec.approveExact": "exact (exact match)",
        "exec.approveSafe": "safe-args (safe arguments)",
        "exec.cmdPlaceholder": "Type and press Enter to add, e.g. go build",
        "exec.cmdHintExact": "Each rule is a full command, compared character-for-character.",
        "exec.cmdHintSafe": "Each rule is a command word (e.g. go build). For commands joined with && || ; |, every segment must match a rule; redirections > < and command substitution ` $() are never allowed.",
        "exec.warn": "Auto-approval grants danger-full-access escalation: the whole command then runs outside the file sandbox. Only add commands that are genuinely safe and that you will not chain with other operations. Every auto-approval is logged.",
        "prov.title": "Sandbox provider (sandbox-tune-provider)",
        "prov.desc": "Appends real cache directories to the sandbox writable allowlist. Only effective when mode is in-place.",
        "prov.enabled": "Enabled",
        "prov.enabledHint": "When off, the sandbox boundary is not modified.",
        "prov.autoDetect": "Auto-detect paths",
        "prov.autoDetectHint": "Runs read-only commands such as go env / npm config get cache to find real cache locations. Recommended.",
        "prov.presets": "Tools to detect",
        "prov.presetsHint": "go detects GOCACHE and GOMODCACHE; cargo detects CARGO_HOME.",
        "prov.userDirs": "User-level directories (none allowed by default)",
        "prov.userDirsHint": "The sandbox only allows writing to “workspace + /tmp + temp”, so dev tools writing ~/.config are refused and trigger prompts. Tick a directory to add it to the writable allowlist — commands still run inside the sandbox, not escalated to full access.",
        "prov.riskPrefix": "Risk: ",
        "prov.rootsPlaceholder": "Absolute path, e.g. /tmp",
        "prov.warn": "Note: granting a directory makes it writable as a whole. Granting a module cache means sandboxed processes can modify it — weigh that yourself.",
        "dirs.userConfig.benefit": "Config directory for many CLIs (opencode, gh, …) — the most common source of prompts.",
        "dirs.userConfig.risk": "Sandboxed processes can read and write all your CLI configs.",
        "dirs.userCache.benefit": "Shared cache directory used by npm / pip / bun and others.",
        "dirs.userCache.risk": "Low risk: losing the cache only slows things down, but its contents can be tampered with.",
        "dirs.userData.benefit": "Application data directory, including state and session data of some tools.",
        "dirs.userData.risk": "Sandboxed processes can modify application data, including databases.",
        "dirs.userState.benefit": "Application runtime state and log directory.",
        "dirs.userState.risk": "Low risk: mostly logs and state.",
        "list.empty": "No entries yet",
        "list.add": "Add",
        "list.remove": "Remove {item}",
        "list.placeholder": "Type and press Enter to add",
        "field.mode": "Mode",
        "field.enabled": "Enabled",
        "field.cacheRoot": "Cache root",
        "field.presets": "Tool presets",
        "field.userDirs": "User directories",
        "field.sandboxRoots": "Extra writable dirs",
        "field.env": "Extra env vars",
        "field.autoDetect": "Auto-detect paths",
        "field.cacheRootPlaceholder": "Empty → $TMPDIR/dsh",
        "field.sandboxRootsPlaceholder": "Absolute path, e.g. /tmp",
        "sess.notReady": "This session is not ready yet",
        "sess.noCommand": "The host does not provide the /sandbox-tune command",
        "sess.submitted": "Submitted",
        "sess.buttonTitle": "Sandbox Tune settings for this session",
        "sess.button": "Sandbox Tune",
        "sess.modalTitle": "Sandbox Tune · this session",
        "sess.close": "Close",
        "sess.description": "Affects this session only. List fields (presets / dirs / env vars) are merged on top of the global values, not replaced; scalar fields (mode / cache root) replace the global value. Clearing returns to the global values. The UI shows the values last set in this browser; overrides are lost after a DSH restart — trust the output of “View current”.",
        "sess.viewCurrent": "View current",
        "sess.clearOverrides": "Clear overrides",
        "sess.override": "This session",
        "sess.inherited": "Inherited",
        "sess.on": "On",
        "sess.off": "Off",
        "sess.expand": "Show {count} items",
        "sess.collapse": "Collapse",
        "sess.globalOnlyBadge": "Global only",
        "sess.globalOnlyNote": "Command approval (autoApproveMode / rules) cannot be set per session: it widens access to full access and must be enabled explicitly."
      },
      "ru": {
        "section.label": "Настройка песочницы",
        "section.subtitle": "Пусть инструменты разработки работают внутри песочницы, а повторных запросов на повышение прав будет меньше.",
        "section.cache": "Кэш: redirect переносит чистые кэши во временный каталог (работает на любой платформе); in-place оставляет пути как есть и выдаёт реальным каталогам кэша право записи (нужны Seatbelt / bwrap, кэш общий с терминалом).",
        "section.dirs": "Записываемые каталоги: добавьте в белый список пользовательские каталоги вроде ~/.config — это убирает запросы «инструменту нужно писать конфиг вне рабочей папки».",
        "section.approve": "Автоодобрение команд: автоматически одобрять повышение прав песочницы по правилам. По умолчанию выключено — перед включением прочитайте предупреждение о рисках.",
        "section.scopeBadge": "Глобально",
        "section.scopeNote": "Эта страница меняет глобальную конфигурацию, действующую для всех сеансов. Чтобы изменить только текущий сеанс, нажмите кнопку «Настройка песочницы» справа от заголовка сеанса или введите {cmd}.",
        "card.noSettings": "Хост не предоставляет сервис settings — чтение и запись конфигурации недоступны.",
        "card.nsMissing": "Хост не предоставляет пространство имён {ns}. Убедитесь, что плагин включён, а поля конфигурации помечены volatile.",
        "card.saved": "Сохранено и применено.",
        "card.loading": "Загрузка…",
        "card.saving": "Сохранение…",
        "card.save": "Сохранить",
        "card.reload": "Перечитать",
        "exec.title": "Исполнитель (sandbox-tune-bash)",
        "exec.desc": "Определяет, куда пишется кэш. В режиме in-place переменные кэша не внедряются — доступ выдаёт provider ниже.",
        "exec.enabled": "Включено",
        "exec.enabledHint": "Если выключено, полностью используется штатный исполнитель; на поведение кэша плагин не влияет.",
        "exec.mode": "Режим",
        "exec.modeInPlaceHint": "Сейчас: in-place — пути кэша не меняются, доступ выдаёт provider. Если бэкенд не поддерживает, автоматически откат на redirect.",
        "exec.modeRedirectHint": "Сейчас: redirect — чистые кэши пишутся во временный каталог; первая сборка после перезапуска — холодная.",
        "exec.modeRedirect": "redirect (перенос)",
        "exec.modeInPlace": "in-place (на месте)",
        "exec.cacheRoot": "Корень кэша (только для redirect)",
        "exec.cacheRootPlaceholder": "Пусто = $TMPDIR/dsh",
        "exec.cacheRootHint": "Пусто → $TMPDIR/dsh. Путь внутри рабочей папки (напр. .dsh/cache) переживёт перезапуск.",
        "exec.presets": "Включённые пресеты инструментов",
        "exec.presetsHint": "Чистые кэши (GOCACHE у go, NPM_CONFIG_CACHE у npm и т.п.) переносятся; хранилища зависимостей — никогда.",
        "exec.approve": "Автоодобрение команд (повышение прав)",
        "exec.approveOffHint": "Сейчас: off — каждое повышение прав спрашивает подтверждение.",
        "exec.approveExactHint": "Сейчас: exact — команда должна посимвольно совпасть с правилом. Безопаснее всего, но срабатывает редко.",
        "exec.approveSafeHint": "Сейчас: safe-args — разрешается команда, начинающаяся с правила и без shell-композиции.",
        "exec.approveOff": "off (выкл.)",
        "exec.approveExact": "exact (точное совпадение)",
        "exec.approveSafe": "safe-args (безопасные аргументы)",
        "exec.cmdPlaceholder": "Введите и нажмите Enter, напр. go build",
        "exec.cmdHintExact": "Каждое правило — полная команда, сравнение посимвольное.",
        "exec.cmdHintSafe": "Каждое правило — слово команды (напр. go build). Для команд, соединённых && || ; |, каждый сегмент должен попадать в правило; перенаправления > < и подстановка команд ` $() не разрешаются.",
        "exec.warn": "Автоодобрение выдаёт повышение до danger-full-access: после этого вся команда выполняется вне файловой песочницы. Добавляйте только заведомо безопасные команды, которые вы не будете склеивать с другими операциями. Каждое автоодобрение пишется в лог.",
        "prov.title": "Провайдер песочницы (sandbox-tune-provider)",
        "prov.desc": "Добавляет реальные каталоги кэша в белый список на запись. Действует только в режиме in-place.",
        "prov.enabled": "Включено",
        "prov.enabledHint": "Если выключено, границы песочницы не меняются.",
        "prov.autoDetect": "Автоопределение путей",
        "prov.autoDetectHint": "Запускает команды только на чтение (go env / npm config get cache), чтобы узнать реальные пути кэша. Рекомендуется.",
        "prov.presets": "Какие инструменты определять",
        "prov.presetsHint": "go определяет GOCACHE и GOMODCACHE; cargo — CARGO_HOME.",
        "prov.userDirs": "Пользовательские каталоги (по умолчанию не разрешены)",
        "prov.userDirsHint": "Песочница разрешает запись только в «рабочая папка + /tmp + временный каталог», поэтому инструменты, пишущие в ~/.config, получают отказ и запрос. Отметьте каталог, чтобы добавить его в белый список на запись — команда по-прежнему выполняется в песочнице, без полного доступа.",
        "prov.riskPrefix": "Риск: ",
        "prov.rootsPlaceholder": "Абсолютный путь, напр. /tmp",
        "prov.warn": "Внимание: разрешение даётся на весь каталог. Разрешив кэш модулей, вы позволяете процессам в песочнице его изменять — решайте сами.",
        "dirs.userConfig.benefit": "Каталог конфигурации многих CLI (opencode, gh и др.) — самый частый источник запросов.",
        "dirs.userConfig.risk": "Процессы в песочнице смогут читать и менять всю конфигурацию ваших CLI.",
        "dirs.userCache.benefit": "Общий каталог кэша, используется npm / pip / bun и другими.",
        "dirs.userCache.risk": "Риск невысокий: потеря кэша лишь замедляет работу, но его содержимое можно подменить.",
        "dirs.userData.benefit": "Каталог данных приложений, включая состояние и данные сеансов некоторых инструментов.",
        "dirs.userData.risk": "Процессы в песочнице смогут изменять данные приложений, включая базы данных.",
        "dirs.userState.benefit": "Каталог состояния и журналов приложений.",
        "dirs.userState.risk": "Риск невысокий: в основном журналы и состояние.",
        "list.empty": "Пока пусто",
        "list.add": "Добавить",
        "list.remove": "Удалить {item}",
        "list.placeholder": "Введите и нажмите Enter, чтобы добавить",
        "field.mode": "Режим",
        "field.enabled": "Включено",
        "field.cacheRoot": "Корень кэша",
        "field.presets": "Пресеты инструментов",
        "field.userDirs": "Пользовательские каталоги",
        "field.sandboxRoots": "Доп. записываемые каталоги",
        "field.env": "Доп. переменные окружения",
        "field.autoDetect": "Автоопределение путей",
        "field.cacheRootPlaceholder": "Пусто → $TMPDIR/dsh",
        "field.sandboxRootsPlaceholder": "Абсолютный путь, напр. /tmp",
        "sess.notReady": "Сеанс ещё не готов",
        "sess.noCommand": "Хост не предоставляет команду /sandbox-tune",
        "sess.submitted": "Отправлено",
        "sess.buttonTitle": "Настройка песочницы для этого сеанса",
        "sess.button": "Настройка песочницы",
        "sess.modalTitle": "Настройка песочницы · этот сеанс",
        "sess.close": "Закрыть",
        "sess.description": "Действует только на этот сеанс. Списковые поля (пресеты / каталоги / переменные) накладываются поверх глобальных, а не заменяют их; скалярные поля (режим / корень кэша) заменяют глобальное значение. Очистка возвращает глобальные значения. Интерфейс показывает значения, последними заданные в этом браузере; после перезапуска DSH переопределения сбрасываются — ориентируйтесь на вывод «Показать текущие».",
        "sess.viewCurrent": "Показать текущие",
        "sess.clearOverrides": "Сбросить переопределения",
        "sess.override": "Этот сеанс",
        "sess.inherited": "Унаследовано",
        "sess.on": "Вкл",
        "sess.off": "Выкл",
        "sess.expand": "Показать {count}",
        "sess.collapse": "Свернуть",
        "sess.globalOnlyBadge": "Только глобально",
        "sess.globalOnlyNote": "Автоодобрение команд (autoApproveMode / правила) нельзя задать для сеанса: оно расширяет доступ до полного и должно включаться явно."
      }
    }

    /** 把带 {cmd} 占位符的句子拆成文本 + <code> 片段。 */
    function withCode(text, cmd) {
      const parts = String(text).split('{cmd}')
      const out = []
      parts.forEach((part, i) => {
        if (i > 0) out.push(h('code', { className: 'dsc-code' }, cmd))
        out.push(part)
      })
      return out
    }

    // slots：设置页 section 必须挂在 slot 上。
    // remote + remote.settings：读写 settings 文档（官方配置页同样声明这两个）。
    const inject = ['slots', 'remote', 'remote.settings', 'sessions', 'locale']

    /** 两个 profile 行的 id —— 它们同时是 settings 命名空间名。 */
    const BASH_NS = 'sandbox-tune-bash'
    const PROVIDER_NS = 'sandbox-tune-provider'

    /** 可选的缓存预设（与 Host 侧 CACHE_PRESETS 的键保持一致）。 */
    const PRESETS = ['go', 'npm', 'bun', 'pip', 'cargo']

    /**
     * 用户级目录预设（与 Host 侧 USER_DIR_PRESETS 的键保持一致）。
     *
     * 每一项都写明收益与风险：放宽文件写入边界是有代价的，
     * 使用者应当看到代价再决定。
     */
    const USER_DIRS = [
      {
        id: 'user-config',
        label: '~/.config',
        benefit: 'dirs.userConfig.benefit',
        risk: 'dirs.userConfig.risk',
      },
      {
        id: 'user-cache',
        label: '~/.cache',
        benefit: 'dirs.userCache.benefit',
        risk: 'dirs.userCache.risk',
      },
      {
        id: 'user-data',
        label: '~/.local/share',
        benefit: 'dirs.userData.benefit',
        risk: 'dirs.userData.risk',
      },
      {
        id: 'user-state',
        label: '~/.local/state',
        benefit: 'dirs.userState.benefit',
        risk: 'dirs.userState.risk',
      },
    ]

    const CSS = `
.dsc-wrap { display: flex; flex-direction: column; gap: 16px; padding: 4px 2px 24px; max-width: 760px; }
.dsc-head-title { font-size: 15px; font-weight: 600; color: var(--dsw-alias-label-primary, #e6e6e6); }
.dsc-head-sub { margin-top: 4px; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary, #999); }
.dsc-card { border: 1px solid var(--dsw-alias-border-l1, #33343a); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; background: var(--dsw-alias-bg-layer-1, #1e1f24); }
.dsc-card-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary, #e6e6e6); }
.dsc-card-desc { font-size: 11px; line-height: 1.6; color: var(--dsw-alias-label-tertiary, #888); }
.dsc-row { display: flex; flex-direction: column; gap: 6px; }
.dsc-label { font-size: 12px; color: var(--dsw-alias-label-primary, #e6e6e6); }
.dsc-hint { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, #888); }
.dsc-seg { display: inline-flex; border: 1px solid var(--dsw-alias-border-l1, #33343a); border-radius: 8px; overflow: hidden; width: fit-content; }
.dsc-seg-btn { background: transparent; color: var(--dsw-alias-label-secondary, #999); border: 0; cursor: pointer; font: inherit; font-size: 12px; padding: 7px 14px; }
.dsc-seg-btn[data-active=true] { background: var(--dsw-alias-state-business-primary, #4b7bec); color: #fff; }
.dsc-input { background: var(--dsw-alias-bg-layer-2, #26272c); color: var(--dsw-alias-label-primary, #e6e6e6); border: 1px solid var(--dsw-alias-border-l1, #33343a); border-radius: 7px; font: inherit; font-size: 12px; padding: 7px 10px; width: 100%; box-sizing: border-box; }
.dsc-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.dsc-chip { background: transparent; color: var(--dsw-alias-label-secondary, #999); border: 1px solid var(--dsw-alias-border-l1, #33343a); border-radius: 999px; cursor: pointer; font: inherit; font-size: 12px; padding: 5px 12px; }
.dsc-chip[data-active=true] { background: var(--dsw-alias-bg-layer-3, #2f3037); color: var(--dsw-alias-label-primary, #e6e6e6); border-color: var(--dsw-alias-label-tertiary, #888); }
.dsc-actions { display: flex; align-items: center; gap: 10px; }
.dsc-btn { background: var(--dsw-alias-bg-layer-2, #26272c); color: var(--dsw-alias-label-primary, #e6e6e6); border: 1px solid var(--dsw-alias-border-l1, #33343a); border-radius: 7px; cursor: pointer; font: inherit; font-size: 12px; padding: 7px 14px; }
.dsc-btn-primary { background: var(--dsw-alias-state-business-primary, #4b7bec); border-color: transparent; color: #fff; }
.dsc-btn:disabled { opacity: 0.55; cursor: default; }
.dsc-status { font-size: 11px; color: var(--dsw-alias-label-tertiary, #888); }
.dsc-status[data-kind=error] { color: var(--dsw-alias-state-error-primary, #e5484d); }
.dsc-status[data-kind=ok] { color: var(--dsw-alias-state-success-primary, #30a46c); }
.dsc-warn { font-size: 11px; line-height: 1.6; color: var(--dsw-alias-state-warning-primary, #f5a623); }
.dsc-hbtn { background: transparent; color: var(--dsw-alias-label-secondary, #999); border: 1px solid transparent; border-radius: 7px; cursor: pointer; font: inherit; font-size: 12px; padding: 4px 9px; white-space: nowrap; }
.dsc-hbtn:hover { background: var(--dsw-alias-bg-layer-2, #26272c); color: var(--dsw-alias-label-primary, #e6e6e6); }
/* Modal 宽度：官方 dialog 默认窄，这里放宽以容纳两列表单 */
.dsc-modal { width: 640px; max-width: calc(100vw - 48px); }
.dsc-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 18px; padding: 4px 0 8px; }
.dsc-field { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
.dsc-field-head { display: flex; align-items: baseline; gap: 7px; min-width: 0; }
.dsc-field-label { font-size: 12px; color: var(--dsw-alias-label-primary, #e6e6e6); }
.dsc-field-source { margin-left: auto; padding: 0 5px; border-radius: 3px; font-size: 10px; line-height: 1.6; color: var(--dsw-alias-label-tertiary, #888); background: var(--dsw-alias-bg-layer-2, #26272c); }
.dsc-field-source[data-override=true] { color: var(--dsw-alias-state-business-primary, #4b7bec); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4b7bec) 14%, transparent); }
.dsc-fold { display: flex; flex-direction: column; gap: 5px; }
.dsc-fold-summary { padding: 6px 9px; border: 1px solid var(--dsw-alias-border-l1, #33343a); border-radius: 7px; background: var(--dsw-alias-bg-layer-2, #26272c); }
.dsc-fold-text { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--dsw-alias-label-secondary, #999); }
.dsc-fold-toggle { align-self: flex-start; background: transparent; border: 0; padding: 0; color: var(--dsw-alias-state-business-primary, #4b7bec); cursor: pointer; font: inherit; font-size: 11px; }
.dsc-fold-toggle:hover { text-decoration: underline; }
.dsc-field-key { font-size: 10px; padding: 0 4px; border-radius: 3px; color: var(--dsw-alias-label-tertiary, #888); background: var(--dsw-alias-bg-layer-2, #26272c); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.dsc-modal-footer { display: flex; align-items: center; gap: 10px; width: 100%; }
.dsc-modal-footer-left { display: flex; gap: 8px; }
.dsc-btn-danger:hover { border-color: var(--dsw-alias-state-error-primary, #e5484d); color: var(--dsw-alias-state-error-primary, #e5484d); }
.dsc-modal-note { grid-column: 1 / -1; display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, #26272c); border: 1px solid var(--dsw-alias-border-l1, #33343a); font-size: 11px; line-height: 1.6; color: var(--dsw-alias-label-secondary, #999); }
/* 列表字段：已添加项显示为表格行，每行右侧带删除按钮 */
.dsc-list { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.dsc-list-table { display: flex; flex-direction: column; border: 1px solid var(--dsw-alias-border-l1, #33343a); border-radius: 7px; overflow: hidden; }
.dsc-list-row { display: flex; align-items: center; gap: 8px; padding: 5px 6px 5px 9px; background: var(--dsw-alias-bg-layer-2, #26272c); }
.dsc-list-row + .dsc-list-row { border-top: 1px solid var(--dsw-alias-border-l1, #33343a); }
.dsc-list-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--dsw-alias-label-primary, #e6e6e6); }
.dsc-list-del { flex: none; width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-tertiary, #888); cursor: pointer; font-size: 14px; line-height: 1; padding: 0; }
.dsc-list-del:hover { background: var(--dsw-alias-interactive-bg-hover, #2f3037); color: var(--dsw-alias-state-error-primary, #e5484d); }
.dsc-list-del:disabled { opacity: 0.5; cursor: default; }
.dsc-list-empty { padding: 7px 9px; border: 1px dashed var(--dsw-alias-border-l1, #33343a); border-radius: 7px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #888); }
.dsc-list-add { display: flex; gap: 6px; }
.dsc-list-addbtn { flex: none; background: var(--dsw-alias-bg-layer-2, #26272c); color: var(--dsw-alias-label-primary, #e6e6e6); border: 1px solid var(--dsw-alias-border-l1, #33343a); border-radius: 7px; cursor: pointer; font: inherit; font-size: 12px; padding: 0 12px; }
.dsc-list-addbtn:disabled { opacity: 0.5; cursor: default; }
@media (max-width: 560px) { .dsc-form { grid-template-columns: minmax(0, 1fr); } }
.dsc-scope-note { margin-top: 10px; display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, #26272c); border: 1px solid var(--dsw-alias-border-l1, #33343a); font-size: 11px; line-height: 1.6; color: var(--dsw-alias-label-secondary, #999); }
.dsc-scope-badge { flex: none; padding: 1px 7px; border-radius: 999px; background: var(--dsw-alias-state-business-primary, #4b7bec); color: #fff; font-size: 10px; font-weight: 600; }
.dsc-code { padding: 1px 5px; border-radius: 4px; background: var(--dsw-alias-bg-layer-3, #2f3037); color: var(--dsw-alias-label-primary, #e6e6e6); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
`

    /**
     * 把 Host 的取值器/普通值统一成可渲染的值。
     *
     * 浏览器侧拿到的是 settings 文档的 `value`，已经是普通 JSON 值；
     * 但不同版本可能给出包装，这里做一次防御性解包。
     *
     * @param {unknown} value - 原始值。
     * @param {unknown} fallback - 兜底值。
     * @returns {unknown} 可用的值。
     */
    function plain(value, fallback) {
      if (value === undefined || value === null) return fallback
      if (typeof value === 'object' && typeof value.get === 'function') return value.get()
      return value
    }

    /** 一个开关行。 */
    function Toggle({ label, hint, checked, onChange, disabled }) {
      return h(
        'div',
        { className: 'dsc-row' },
        h(
          'label',
          { className: 'dsc-label', style: { display: 'flex', alignItems: 'center', gap: 8 } },
          h('input', {
            type: 'checkbox',
            checked: Boolean(checked),
            disabled,
            onChange: event => onChange(event.target.checked),
          }),
          label,
        ),
        hint ? h('div', { className: 'dsc-hint' }, hint) : null,
      )
    }

    /** 二选一的分段控件。 */
    function Segmented({ label, hint, value, options, onChange, disabled }) {
      return h(
        'div',
        { className: 'dsc-row' },
        h('div', { className: 'dsc-label' }, label),
        h(
          'div',
          { className: 'dsc-seg' },
          options.map(option =>
            h(
              'button',
              {
                key: option.value,
                type: 'button',
                className: 'dsc-seg-btn',
                'data-active': String(value === option.value),
                disabled,
                onClick: () => onChange(option.value),
              },
              option.label,
            ),
          ),
        ),
        hint ? h('div', { className: 'dsc-hint' }, hint) : null,
      )
    }

    /** 多选标签组。 */
    function Chips({ label, hint, values, onChange, disabled }) {
      const set = new Set(values ?? [])
      return h(
        'div',
        { className: 'dsc-row' },
        h('div', { className: 'dsc-label' }, label),
        h(
          'div',
          { className: 'dsc-chips' },
          PRESETS.map(name =>
            h(
              'button',
              {
                key: name,
                type: 'button',
                className: 'dsc-chip',
                'data-active': String(set.has(name)),
                disabled,
                onClick: () => {
                  const next = new Set(set)
                  if (next.has(name)) next.delete(name)
                  else next.add(name)
                  onChange([...next])
                },
              },
              name,
            ),
          ),
        ),
        hint ? h('div', { className: 'dsc-hint' }, hint) : null,
      )
    }

    /**
     * 一个命名空间的表单卡片。
     *
     * 读取走 `settings.describe`，写入走 `settings.update`；
     * 每次写入带上 revision 做乐观并发，避免覆盖别处的改动。
     */
    function NamespaceCard({ ctx, ns, title, desc, children, t }) {
      const [view, setView] = useState(null)
      const [draft, setDraft] = useState(null)
      const [status, setStatus] = useState(null)
      const [busy, setBusy] = useState(false)

      const load = useCallback(async () => {
        try {
          // 浏览器侧的远端接口挂在 ctx.remote 属性上（不是 ctx.get('remote')）。
          const settings = ctx.remote?.settings
          if (!settings) {
            setStatus({ kind: 'error', text: t('card.noSettings') })
            return
          }
          const described = await settings.describe()
          if (described?.error) {
            setStatus({ kind: 'error', text: String(described.error.message ?? described.error) })
            return
          }
          const row = (described?.value?.namespaces ?? []).find(item => item.ns === ns)
          if (!row) {
            setStatus({
              kind: 'error',
              text: t('card.nsMissing', { ns }),
            })
            return
          }
          setView(row)
          setDraft(row.value ?? {})
          setStatus(null)
        } catch (error) {
          setStatus({ kind: 'error', text: String(error?.message ?? error) })
        }
      }, [ctx, ns])

      useEffect(() => {
        load()
      }, [load])

      const save = useCallback(async () => {
        if (!draft || !view) return
        setBusy(true)
        setStatus(null)
        try {
          const result = await ctx.remote.settings.update(ns, draft, view.revision)
          if (result?.error) {
            setStatus({ kind: 'error', text: String(result.error.message ?? result.error) })
            return
          }
          setView(result.value)
          setDraft(result.value?.value ?? draft)
          setStatus({ kind: 'ok', text: t('card.saved') })
        } catch (error) {
          setStatus({ kind: 'error', text: String(error?.message ?? error) })
        } finally {
          setBusy(false)
        }
      }, [ctx, ns, draft, view])

      const dirty = Boolean(draft && view && JSON.stringify(draft) !== JSON.stringify(view.value ?? {}))

      if (!draft) {
        return h(
          'section',
          { className: 'dsc-card' },
          h('div', { className: 'dsc-card-title' }, title),
          h('div', { className: 'dsc-hint' }, status?.text ?? t('card.loading')),
        )
      }

      return h(
        'section',
        { className: 'dsc-card' },
        h('div', { className: 'dsc-card-title' }, title),
        desc ? h('div', { className: 'dsc-card-desc' }, desc) : null,
        children({ draft, setDraft, busy }),
        h(
          'div',
          { className: 'dsc-actions' },
          h(
            'button',
            {
              type: 'button',
              className: 'dsc-btn dsc-btn-primary',
              disabled: busy || !dirty,
              onClick: save,
            },
            busy ? t('card.saving') : t('card.save'),
          ),
          h(
            'button',
            { type: 'button', className: 'dsc-btn', disabled: busy, onClick: load },
            t('card.reload'),
          ),
          status
            ? h('span', { className: 'dsc-status', 'data-kind': status.kind }, status.text)
            : null,
        ),
      )
    }

    /** 设置页主体。 */
    function Section({ ctx, t }) {
      return h(
        'div',
        { className: 'dsc-wrap' },
        h(
          'div',
          null,
          h('div', { className: 'dsc-head-title' }, t('section.label')),
          h(
            'div',
            { className: 'dsc-head-sub' },
            t('section.subtitle'),
            h('br'),
            t('section.cache'),
            h('br'),
            t('section.dirs'),
            h('br'),
            t('section.approve'),
          ),
          // 明确告诉用户「这里改的是全局」，否则会一直在设置页找会话级选项。
          h(
            'div',
            { className: 'dsc-scope-note' },
            h('span', { className: 'dsc-scope-badge' }, t('section.scopeBadge')),
            h('span', null, ...withCode(t('section.scopeNote'), '/sandbox-tune')),
          ),
        ),

        h(NamespaceCard, {
          ctx,
          ns: BASH_NS,
          t,
          title: t('exec.title'),
          desc: t('exec.desc'),
          children: ({ draft, setDraft, busy }) =>
            h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
              h(Toggle, {
                label: t('exec.enabled'),
                hint: t('exec.enabledHint'),
                checked: plain(draft.enabled, true),
                disabled: busy,
                onChange: value => setDraft({ ...draft, enabled: value }),
              }),
              h(Segmented, {
                label: t('exec.mode'),
                hint:
                  plain(draft.mode, 'redirect') === 'in-place'
                    ? t('exec.modeInPlaceHint')
                    : t('exec.modeRedirectHint'),
                value: plain(draft.mode, 'redirect'),
                disabled: busy,
                options: [
                  { value: 'redirect', label: t('exec.modeRedirect') },
                  { value: 'in-place', label: t('exec.modeInPlace') },
                ],
                onChange: value => setDraft({ ...draft, mode: value }),
              }),
              h(
                'div',
                { className: 'dsc-row' },
                h('div', { className: 'dsc-label' }, t('exec.cacheRoot')),
                h('input', {
                  className: 'dsc-input',
                  type: 'text',
                  value: plain(draft.cacheRoot, ''),
                  disabled: busy || plain(draft.mode, 'redirect') === 'in-place',
                  placeholder: t('exec.cacheRootPlaceholder'),
                  onChange: event => setDraft({ ...draft, cacheRoot: event.target.value }),
                }),
                h(
                  'div',
                  { className: 'dsc-hint' },
                  t('exec.cacheRootHint'),
                ),
              ),
              h(Chips, {
                label: t('exec.presets'),
                hint: t('exec.presetsHint'),
                values: plain(draft.presets, ['go']),
                disabled: busy,
                onChange: value => setDraft({ ...draft, presets: value }),
              }),

              // ---- 命令授权 ----
              h(
                'div',
                { style: { height: 1, background: 'var(--dsw-alias-border-l1, #33343a)', margin: '2px 0' } },
              ),
              h(Segmented, {
                label: t('exec.approve'),
                hint:
                  plain(draft.autoApproveMode, 'off') === 'off'
                    ? t('exec.approveOffHint')
                    : plain(draft.autoApproveMode, 'off') === 'exact'
                      ? t('exec.approveExactHint')
                      : t('exec.approveSafeHint'),
                value: plain(draft.autoApproveMode, 'off'),
                disabled: busy,
                options: [
                  { value: 'off', label: t('exec.approveOff') },
                  { value: 'exact', label: t('exec.approveExact') },
                  { value: 'safe-args', label: t('exec.approveSafe') },
                ],
                onChange: value => setDraft({ ...draft, autoApproveMode: value }),
              }),
              h(ListEditor, {
                field: { key: 'autoApproveCommands' },
                items: plain(draft.autoApproveCommands, []),
                busy: busy || plain(draft.autoApproveMode, 'off') === 'off',
                placeholder: t('exec.cmdPlaceholder'),
                t,
                // 全局页是「先编辑后保存」，所以只写草稿，不立即提交。
                onCommit: value => setDraft({ ...draft, autoApproveCommands: value }),
                hint:
                  plain(draft.autoApproveMode, 'off') === 'exact'
                    ? t('exec.cmdHintExact')
                    : t('exec.cmdHintSafe'),
              }),
              h(
                'div',
                { className: 'dsc-warn' },
                t('exec.warn'),
              ),
            ),
        }),

        h(NamespaceCard, {
          ctx,
          ns: PROVIDER_NS,
          t,
          title: t('prov.title'),
          desc: t('prov.desc'),
          children: ({ draft, setDraft, busy }) =>
            h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
              h(Toggle, {
                label: t('prov.enabled'),
                hint: t('prov.enabledHint'),
                checked: plain(draft.enabled, true),
                disabled: busy,
                onChange: value => setDraft({ ...draft, enabled: value }),
              }),
              h(Toggle, {
                label: t('prov.autoDetect'),
                hint: t('prov.autoDetectHint'),
                checked: plain(draft.autoDetect, true),
                disabled: busy,
                onChange: value => setDraft({ ...draft, autoDetect: value }),
              }),
              h(Chips, {
                label: t('prov.presets'),
                hint: t('prov.presetsHint'),
                values: plain(draft.presets, ['go']),
                disabled: busy,
                onChange: value => setDraft({ ...draft, presets: value }),
              }),
              // 用户级目录预设：解决「开发工具必须写工作区外配置」的弹窗。
              h(
                'div',
                { className: 'dsc-row' },
                h('div', { className: 'dsc-label' }, t('prov.userDirs')),
                h(
                  'div',
                  { className: 'dsc-hint' },
                  t('prov.userDirsHint'),
                ),
                h(
                  'div',
                  { className: 'dsc-chips', style: { flexDirection: 'column', alignItems: 'stretch', gap: 8 } },
                  USER_DIRS.map(item => {
                    const picked = (plain(draft.userDirs, []) ?? []).includes(item.id)
                    return h(
                      'label',
                      {
                        key: item.id,
                        style: {
                          display: 'flex',
                          gap: 8,
                          alignItems: 'flex-start',
                          cursor: busy ? 'default' : 'pointer',
                          padding: '6px 8px',
                          borderRadius: 7,
                          border: '1px solid var(--dsw-alias-border-l1, #33343a)',
                        },
                      },
                      h('input', {
                        type: 'checkbox',
                        checked: picked,
                        disabled: busy,
                        style: { marginTop: 2 },
                        onChange: event => {
                          const current = new Set(plain(draft.userDirs, []) ?? [])
                          if (event.target.checked) current.add(item.id)
                          else current.delete(item.id)
                          setDraft({ ...draft, userDirs: [...current] })
                        },
                      }),
                      h(
                        'span',
                        { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
                        h('span', { className: 'dsc-label' }, item.label),
                        h('span', { className: 'dsc-hint' }, t(item.benefit)),
                        h('span', { className: 'dsc-warn' }, t('prov.riskPrefix') + t(item.risk)),
                      ),
                    )
                  }),
                ),
              ),
              h(ListEditor, {
                field: { key: 'sandboxRoots' },
                items: plain(draft.sandboxRoots, []),
                busy,
                placeholder: t('prov.rootsPlaceholder'),
                t,
                onCommit: value => setDraft({ ...draft, sandboxRoots: value }),
              }),
              h(
                'div',
                { className: 'dsc-warn' },
                t('prov.warn'),
              ),
            ),
        }),
      )
    }

    /**
     * 列表字段编辑器：逐条添加，已添加的显示为表格行，每行带删除按钮。
     *
     * 为什么不用「逗号分隔的文本框」：路径和预设值本身可能含空格与逗号
     * （macOS 的 `Application Support`、env 的 `A=1,B=2`），让用户在单个
     * 文本框里用逗号分隔既容易输错，也看不出当前到底有几项。
     *
     * 每次增删都立刻提交给 Host（走命令），不做本地暂存 —— 避免界面显示
     * 与真实配置不一致，那比不显示更糟。
     *
     * @param {object} props - 组件属性。
     * @returns {object} React 元素。
     */
    function ListEditor({ field, items, busy, onCommit, placeholder, hint, t }) {
      const list = Array.isArray(items) ? items : []
      const [text, setText] = useState('')

      const add = () => {
        const value = text.trim()
        if (value.length === 0) return
        // 已存在就不重复添加：列表是集合语义，重复项对这些字段没有意义。
        if (list.includes(value)) {
          setText('')
          return
        }
        onCommit([...list, value])
        setText('')
      }

      const remove = index => {
        const next = list.filter((_, i) => i !== index)
        onCommit(next)
      }

      return h(
        'div',
        { className: 'dsc-list' },
        list.length > 0
          ? h(
              'div',
              { className: 'dsc-list-table' },
              ...list.map((item, index) =>
                h(
                  'div',
                  { key: `${item}-${index}`, className: 'dsc-list-row' },
                  h('code', { className: 'dsc-list-value', title: item }, item),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dsc-list-del',
                      disabled: busy,
                      title: t('list.remove', { item }),
                      'aria-label': t('list.remove', { item }),
                      onClick: () => remove(index),
                    },
                    '×',
                  ),
                ),
              ),
            )
          : h('div', { className: 'dsc-list-empty' }, t('list.empty')),
        h(
          'div',
          { className: 'dsc-list-add' },
          h('input', {
            className: 'dsc-input',
            type: 'text',
            disabled: busy,
            placeholder: placeholder ?? t('list.placeholder'),
            value: text,
            onChange: event => setText(event.target.value),
            onKeyDown: event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                add()
              }
            },
          }),
          h(
            'button',
            { type: 'button', className: 'dsc-list-addbtn', disabled: busy || text.trim().length === 0, onClick: add },
            t('list.add'),
          ),
        ),
        hint ? h('div', { className: 'dsc-hint' }, hint) : null,
      )
    }

    /** 会话级可设置字段（与 Host 侧 OVERRIDABLE 保持一致，命令授权两项除外）。 */
    const SESSION_FIELDS = [
      { key: 'mode', labelKey: 'field.mode', kind: 'enum', options: ['redirect', 'in-place'] },
      { key: 'enabled', labelKey: 'field.enabled', kind: 'bool' },
      { key: 'cacheRoot', labelKey: 'field.cacheRoot', kind: 'text', placeholderKey: 'field.cacheRootPlaceholder' },
      { key: 'presets', labelKey: 'field.presets', kind: 'list', placeholder: 'go / npm / bun / pip / cargo' },
      { key: 'userDirs', labelKey: 'field.userDirs', kind: 'list', placeholder: 'user-config / user-cache / user-data / user-state' },
      { key: 'sandboxRoots', labelKey: 'field.sandboxRoots', kind: 'list', placeholderKey: 'field.sandboxRootsPlaceholder' },
      { key: 'env', labelKey: 'field.env', kind: 'list', placeholder: 'KEY=VALUE' },
      { key: 'autoDetect', labelKey: 'field.autoDetect', kind: 'bool' },
    ]

    /**
     * 会话级配置：头部按钮 + 官方 Modal 弹窗。
     *
     * 用官方的 `Modal`（来自 ui-primitives 共享模块）而不是自绘下拉层：
     * 下拉层在窄宽度下会把 8 个字段挤成一列，且缺焦点陷阱与遮罩。
     * 官方 Modal 自带 portal、焦点陷阱、Escape、遮罩点击、aria 语义。
     *
     * 读写都走 `/sandbox-tune` 斜杠命令，与命令入口共用同一套 Host 逻辑 ——
     * 避免前后端各写一份校验，两边行为不一致。
     *
     * 为什么放在会话头部：设置页是全局面板，拿不到当前会话；而
     * `conversation.session.header.actions` 是 session 作用域的 list slot。
     *
     * @param {object} props - slot props。
     * @returns {object} React 元素。
     */
    function SessionPanel({ ctx, sessionId, t }) {
      const [open, setOpen] = useState(false)
      const [status, setStatus] = useState(null)
      const [busy, setBusy] = useState(false)

      // 会话级覆盖的界面缓存。
      //
      // 为什么需要它：覆盖表存在 Host 进程内存里（按 sessionId 键），
      // 前端没有任何接口能读回来 —— `command()` 只返回 {matched}，
      // 结果以 flow 节点渲染；`settings.describe` 返回的是全局值。
      // 而组件在切换会话时会重新挂载，draft 会重置为空，
      // 于是「切走再切回」看起来像配置丢了。
      //
      // 用 sessionStorage 按 sessionId 缓存，让同一浏览器内切换会话能正确显示。
      // **局限**：这不是真实状态同步 —— 换设备、清缓存、或从别处改了配置时，
      // 界面显示的是上次在此浏览器里设置的值。真实生效值始终以 Host 为准，
      // 「查看当前」会打印真实值供核对。
      const cacheKey = `sandbox-tune:${sessionId}`
      const readCache = () => {
        try {
          const raw = globalThis.sessionStorage?.getItem(cacheKey)
          return raw === null || raw === undefined ? {} : JSON.parse(raw)
        } catch {
          return {}
        }
      }
      const writeCache = (next) => {
        try {
          globalThis.sessionStorage?.setItem(cacheKey, JSON.stringify(next))
        } catch {
          // 隐私模式 / 配额满时忽略：缓存只是显示优化，不该让操作失败。
        }
      }

      const [draft, setDraftState] = useState(readCache)

      // 包装 setDraft：每次写入都同步缓存，避免漏掉某个调用点。
      const setDraft = useCallback((valueOrUpdater) => {
        setDraftState((prev) => {
          const next = typeof valueOrUpdater === 'function' ? valueOrUpdater(prev) : valueOrUpdater
          writeCache(next)
          return next
        })
      }, [cacheKey])

      // 切换会话时（sessionId 变化）重新读缓存。
      useEffect(() => {
        setDraftState(readCache())
      }, [cacheKey])

      /**
       * 全局配置值：用于显示「本会话没覆盖时继承什么」。
       *
       * 弹窗里的 draft 只记录**本会话显式覆盖的值**，所以没覆盖的字段
       * 此前显示为空 —— 看起来像「什么都没有」，实际是继承了全局值。
       * 这里把全局值读出来，让每个字段都能显示「当前生效值」。
       */
      const [globalValues, setGlobalValues] = useState({})

      const loadGlobal = useCallback(async () => {
        try {
          const described = await ctx.remote?.settings?.describe()
          if (described?.error) return
          const namespaces = described?.value?.namespaces ?? []
          const ex = namespaces.find((item) => item.ns === 'sandbox-tune-bash')
          const pv = namespaces.find((item) => item.ns === 'sandbox-tune-provider')
          // 两个命名空间的字段合并展示：执行器管缓存与授权规则，
          // provider 管目录与探测。会话级字段是它们并集的子集。
          setGlobalValues({ ...(pv?.value ?? {}), ...(ex?.value ?? {}) })
        } catch {
          // 读不到全局值不影响操作，只是少了「继承自全局」的提示。
        }
      }, [ctx])

      // 打开弹窗时读一次全局值。
      useEffect(() => {
        if (open) loadGlobal()
      }, [open, loadGlobal])

      /**
       * 打开弹窗时拉取全局配置，供「继承值」显示。
       *
       * 两个命名空间都要读：执行器卡片管 mode/cacheRoot/presets/env，
       * provider 卡片管 autoDetect/userDirs/sandboxRoots。
       */
      useEffect(() => {
        if (!open) return undefined
        let cancelled = false
        const load = async () => {
          const settings = ctx.remote?.settings
          if (!settings?.describe) return
          try {
            const described = await settings.describe()
            if (cancelled || described?.error) return
            const rows = described?.value?.namespaces ?? []
            /** @type {Record<string, unknown>} */
            const merged = {}
            for (const ns of ['sandbox-tune-bash', 'sandbox-tune-provider']) {
              const row = rows.find(item => item.ns === ns)
              if (row?.value) Object.assign(merged, row.value)
            }
            if (!cancelled) setGlobalValues(merged)
          } catch {
            // 读不到全局值就只显示覆盖值：退化为原行为，不影响设置。
          }
        }
        load()
        return () => { cancelled = true }
      }, [open, ctx])

      /**
       * 某字段的显示值：有会话覆盖就用覆盖值，否则用全局值。
       *
       * @param {string} key - 字段名。
       * @returns {unknown} 显示值。
       */
      const valueOfField = useCallback(
        (key) => (Object.hasOwn(draft, key) ? draft[key] : globalValues[key]),
        [draft, globalValues],
      )

      /**
       * 该字段是否来自会话覆盖（而非继承全局）。
       *
       * @param {string} key - 字段名。
       * @returns {boolean} 有覆盖返回 true。
       */
      const isOverridden = useCallback((key) => Object.hasOwn(draft, key), [draft])

      /**
       * 哪些「继承自全局」的列表字段被展开了。
       *
       * 全局的 presets / userDirs 可能有十几项，全量渲染会把弹窗撑得很长，
       * 而多数时候用户只是想看「本会话改了什么」。所以继承值的列表默认
       * 折叠成一行摘要，点了才展开。
       *
       * 会话自己覆盖的列表不折叠 —— 那是用户刚设的，需要看得见。
       */
      const [expanded, setExpanded] = useState({})

      /**
       * 执行一条命令。
       *
       * 命令结果以 flow 节点渲染，不回传文本；这里只关心是否被接收。
       */
      const run = useCallback(
        async line => {
          // 浏览器侧要求先在 inject 里声明 'sessions' 才能直接访问。
          const live = ctx.sessions?.binding?.(sessionId)?.session
          if (!live) {
            setStatus({ kind: 'error', text: t('sess.notReady') })
            return false
          }
          setBusy(true)
          setStatus(null)
          try {
            const result = await live.command(line)
            if (result?.error) {
              setStatus({ kind: 'error', text: String(result.error.message ?? result.error) })
              return false
            }
            if (!result?.value?.matched) {
              setStatus({ kind: 'error', text: t('sess.noCommand') })
              return false
            }
            setStatus({ kind: 'ok', text: t('sess.submitted') })
            return true
          } catch (error) {
            setStatus({ kind: 'error', text: String(error?.message ?? error) })
            return false
          } finally {
            setBusy(false)
          }
        },
        [ctx, sessionId],
      )

      /** 提交单个字段。 */
      const submitField = useCallback(
        (field, value) => {
          let rendered
          if (field.kind === 'bool') rendered = String(value)
          else if (field.kind === 'list') rendered = (value ?? []).join(',')
          else rendered = String(value ?? '')
          return run(`/sandbox-tune set ${field.key} ${rendered}`.trim())
        },
        [run],
      )

      const close = useCallback(() => {
        setOpen(false)
        setStatus(null)
      }, [])

      return h(
        React.Fragment,
        null,
        h(
          'button',
          {
            type: 'button',
            className: 'dsc-hbtn',
            onClick: () => setOpen(true),
            title: t('sess.buttonTitle'),
          },
          t('sess.button'),
        ),
        h(
          Modal,
          {
            open,
            onClose: close,
            title: t('sess.modalTitle'),
            closeLabel: t('sess.close'),
            description: t('sess.description'),
            className: 'dsc-modal',
            footer: h(
              'div',
              { className: 'dsc-modal-footer' },
              h(
                'div',
                { className: 'dsc-modal-footer-left' },
                h(
                  'button',
                  { type: 'button', className: 'dsc-btn', disabled: busy, onClick: () => run('/sandbox-tune') },
                  t('sess.viewCurrent'),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsc-btn dsc-btn-danger',
                    disabled: busy,
                    onClick: async () => {
                      setDraft({})
                      await run('/sandbox-tune reset')
                    },
                  },
                  t('sess.clearOverrides'),
                ),
              ),
              status
                ? h('span', { className: 'dsc-status', 'data-kind': status.kind }, status.text)
                : null,
            ),
          },
          h(
            'div',
            { className: 'dsc-form' },
            ...SESSION_FIELDS.map(field =>
              h(
                'div',
                { key: field.key, className: 'dsc-field' },
                h(
                  'div',
                  { className: 'dsc-field-head' },
                  h('span', { className: 'dsc-field-label' }, t(field.labelKey)),
                  h('code', { className: 'dsc-field-key' }, field.key),
                  // 标出来源：有覆盖是「本会话」，否则是「继承」。
                  // 不标的话，用户看不出当前值到底是自己设的还是全局的。
                  h(
                    'span',
                    {
                      className: 'dsc-field-source',
                      'data-override': String(isOverridden(field.key)),
                    },
                    isOverridden(field.key) ? t('sess.override') : t('sess.inherited'),
                  ),
                ),
                field.kind === 'enum' || field.kind === 'bool'
                  ? h(
                      'div',
                      { className: 'dsc-seg' },
                      (field.kind === 'bool' ? ['true', 'false'] : field.options).map(option =>
                        h(
                          'button',
                          {
                            key: option,
                            type: 'button',
                            className: 'dsc-seg-btn',
                            'data-active': String(String(valueOfField(field.key) ?? '') === option),
                            disabled: busy,
                            onClick: () => {
                              setDraft(d => ({ ...d, [field.key]: option }))
                              submitField(field, option)
                            },
                          },
                          field.kind === 'bool' ? (option === 'true' ? t('sess.on') : t('sess.off')) : option,
                        ),
                      ),
                    )
                  : field.kind === 'list'
                    ? (() => {
                        const items = valueOfField(field.key)
                        const list = Array.isArray(items) ? items : []
                        const overridden = isOverridden(field.key)
                        const isOpen = expanded[field.key] === true
                        // 继承来的长列表默认折叠：只显示摘要 + 展开按钮。
                        // 空列表没有折叠的必要，直接显示「暂无条目」。
                        if (!overridden && list.length > 2 && !isOpen) {
                          return h(
                            'div',
                            { className: 'dsc-fold' },
                            h(
                              'div',
                              { className: 'dsc-fold-summary' },
                              h('code', { className: 'dsc-fold-text' }, list.join(', ')),
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'dsc-fold-toggle',
                                onClick: () => setExpanded((prev) => ({ ...prev, [field.key]: true })),
                              },
                              t('sess.expand', { count: list.length }),
                            ),
                          )
                        }
                        // 继承值展开后给一个「收起」，否则只能靠重开弹窗复原。
                        // 会话覆盖的列表不折叠，也就不需要收起。
                        const collapsible = !overridden && list.length > 2
                        return h(
                          'div',
                          { className: 'dsc-fold' },
                          collapsible && isOpen
                            ? h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'dsc-fold-toggle',
                                  onClick: () => setExpanded((prev) => ({ ...prev, [field.key]: false })),
                                },
                                t('sess.collapse'),
                              )
                            : null,
                          h(ListEditor, {
                            field,
                            items: list,
                            busy,
                            placeholder: field.placeholderKey ? t(field.placeholderKey) : field.placeholder,
                            t,
                            // 列表编辑器的每次增删都直接提交，不做本地暂存：
                            // 界面显示必须与真实配置一致。
                            onCommit: next => {
                              setDraft((d) => ({ ...d, [field.key]: next }))
                              submitField(field, next)
                            },
                          }),
                        )
                      })()
                    : h('input', {
                        className: 'dsc-input',
                        type: 'text',
                        disabled: busy,
                        placeholder: field.placeholderKey ? t(field.placeholderKey) : (field.placeholder ?? ''),
                        value: (valueOfField(field.key) ?? '').toString(),
                        onChange: event => setDraft(d => ({ ...d, [field.key]: event.target.value })),
                        onKeyDown: event => {
                          if (event.key === 'Enter') submitField(field, event.target.value)
                        },
                      }),
              ),
            ),
            h(
              'div',
              { className: 'dsc-modal-note' },
              h('span', { className: 'dsc-scope-badge' }, t('sess.globalOnlyBadge')),
              h(
                'span',
                null,
                t('sess.globalOnlyNote'),
              ),
            ),
          ),
        ),
      )
    }

    function apply(ctx) {
      // 本地化：注册字典（zh 源语言 / en 基线 / ru），并取活翻译器。
      ctx.effect(() => ctx.locale.register(NS, DICT), 'dsh-sandbox-tune: dictionaries')
      const t = ctx.locale.bind(NS)

      // 样式只注入一次，卸载时移除。
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.plugin = 'dsh-sandbox-tune'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'dsh-sandbox-tune: styles')

      // 会话头部的入口：session 作用域，组件与 inject 都能拿到 sessionId。
      // 设置页是全局面板拿不到会话，所以会话级设置放在这里。
      ctx.slots.inject('conversation.session.header.actions', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.actions',
            id: 'sandbox-tune-session',
            order: 30,
            locale: NS,
            // 组件本身会收到 sessionId 作为标准 Session prop，
            // 这里不重复注入，避免两处来源不一致。
          },
          props => h(SessionPanel, { ctx, sessionId: props.sessionId, t: props.t }),
        ),
      )

      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'sandbox-tune',
            order: 13,
            label: () => t('section.label'),
            locale: NS,
          },
          props => h(Section, { ctx, t: props.t }),
        ),
      )
    }

    exports.apply = apply
    exports.inject = inject
    exports.name = 'dsh-sandbox-tune'
    return module.exports
  },
})
