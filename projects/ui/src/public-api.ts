/**
 * Публичный API библиотеки UI компонентов
 *
 * Этот файл определяет, какие компоненты, сервисы и типы
 * будут доступны для импорта из библиотеки @uilib
 *
 * @example
 * \`\`\`typescript
 * import {
 *   SidebarComponent,
 *   AvatarComponent,
 *   User
 * } from '@uilib';
 * \`\`\`
 *
 * @format
 */

// Экспортируем все компоненты из папки components
export * from "./lib/components";
export * from "./lib/services/desktop-layout.service";
export * from "./lib/services/theme.service";
export * from "./lib/components/primitives/image-framing/image-framing.directive";
