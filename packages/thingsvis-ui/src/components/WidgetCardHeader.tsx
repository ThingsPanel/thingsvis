import React from 'react';
import type { ICardStyle } from '@thingsvis/schema';
import { cardHeading, resolveCardTitle, shouldShowCardHeader } from '../utils/cardStyle';

export interface WidgetCardHeaderProps {
  card?: ICardStyle;
  nodeName?: string;
  titleColor?: string;
  subtitleColor?: string;
}

export const WidgetCardHeader: React.FC<WidgetCardHeaderProps> = ({
  card,
  nodeName,
  titleColor = '#0f172a',
  subtitleColor = 'rgba(100, 116, 139, 0.9)',
}) => {
  if (!shouldShowCardHeader(card, nodeName)) return null;

  const title = resolveCardTitle(card, nodeName);
  const subtitle = card?.subtitle?.trim() ?? '';
  const showSubtitle = card?.showSubtitle === true && !!subtitle;

  return (
    <div style={{ flex: '0 0 auto', marginBottom: cardHeading.gap }}>
      {title ? (
        <div
          title={title}
          style={{
            fontSize: card?.titleFontSize ?? 16,
            fontWeight: 600,
            lineHeight: 1.5,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            color: titleColor,
            fontFamily: cardHeading.font,
          }}
        >
          {title}
        </div>
      ) : null}
      {showSubtitle ? (
        <div
          style={{
            marginTop: title ? cardHeading.subtitleGap : 0,
            fontSize: cardHeading.caption,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            lineHeight: cardHeading.captionLine,
            color: subtitleColor,
            fontFamily: cardHeading.font,
          }}
        >
          {subtitle}
        </div>
      ) : null}
    </div>
  );
};
