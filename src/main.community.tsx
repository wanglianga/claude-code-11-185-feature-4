/**
 * src/main.community.tsx
 *
 * 社区自托管页入口。与官方站入口使用完全相同的居民端应用与
 * 共用组件，但社区引导代码更多（横幅、语言解析、自托管心跳），
 * 且引导模块在入口最先引入，因此同一共用组件在本入口产物中
 * 的生成位置与官方站不同——同一公开异常在两个入口会落在
 * 不同的生成位置。
 *
 * 携带 ?portal=1 时切换为居民“个人回执”私人入口（独立登录态），
 * 与官方站共用同一份回执组件。
 */

import {
  bootstrapSite,
  SITE_TITLE,
  COMMUNITY_BANNER,
} from './entries/communityPrelude';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ResidentApp } from './app/App';
import { ResidentPortal } from './resident/ResidentPortal';
import { installGlobalErrorHooks } from './app/diagnostics';
import './styles.css';

declare const __ENTRY__: string;
declare const __RELEASE__: string;

installGlobalErrorHooks();
const locale = bootstrapSite();

const container = document.getElementById('root');
if (container) {
  const isPortal = new URLSearchParams(window.location.search).has('portal');
  createRoot(container).render(
    isPortal ? (
      <ResidentPortal />
    ) : (
      <ResidentApp siteTitle={SITE_TITLE} locale={locale} banner={COMMUNITY_BANNER} />
    ),
  );
}
