/**
 * src/main.official.tsx
 *
 * 官方站入口。与社区入口使用完全相同的居民端应用与共用组件，
 * 仅站点引导代码不同。引导模块在入口最先引入，官方站引导
 * 代码很短，因此共用组件在本入口产物中的生成位置靠前。
 *
 * 携带 ?portal=1 时切换为居民“个人回执”私人入口（独立登录态）。
 */

import { bootstrapSite, SITE_TITLE, SITE_LOCALE } from './entries/officialPrelude';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ResidentApp } from './app/App';
import { ResidentPortal } from './resident/ResidentPortal';
import { installGlobalErrorHooks } from './app/diagnostics';
import './styles.css';

installGlobalErrorHooks();
bootstrapSite();

const container = document.getElementById('root');
if (container) {
  const isPortal = new URLSearchParams(window.location.search).has('portal');
  createRoot(container).render(
    isPortal ? (
      <ResidentPortal />
    ) : (
      <ResidentApp siteTitle={SITE_TITLE} locale={SITE_LOCALE} />
    ),
  );
}
