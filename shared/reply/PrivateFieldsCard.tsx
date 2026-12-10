/**
 * shared/reply/PrivateFieldsCard.tsx
 *
 * 私密字段卡片（共用开放组件）。
 * 仅当视图中存在 privateFields 时渲染——服务端只把该字段发给
 * 丙本人或获准工作人员，其他居民的接口响应里根本不含此结构。
 */

import React from 'react';
import type { PrivateFields } from './types';

const LABELS: ReadonlyArray<readonly [keyof PrivateFields, string]> = [
  ['realName', '真实姓名'],
  ['contactPhone', '联系电话'],
  ['homeAddress', '居住地址'],
  ['idLastFour', '证件号后四位'],
  ['healthNote', '健康情况说明'],
  ['visitPlan', '上门告知安排'],
];

export interface PrivateFieldsCardProps {
  readonly fields: PrivateFields;
}

export function PrivateFieldsCard(props: PrivateFieldsCardProps): React.JSX.Element {
  return (
    <section className="private-fields" data-testid="private-fields">
      <h3>私密字段（仅本人与获准工作人员可见）</h3>
      <dl>
        {LABELS.map(([key, label]) => (
          <React.Fragment key={key}>
            <dt>{label}</dt>
            <dd data-testid={`private-${key}`}>{props.fields[key]}</dd>
          </React.Fragment>
        ))}
      </dl>
    </section>
  );
}
