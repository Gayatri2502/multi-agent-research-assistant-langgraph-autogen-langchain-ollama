import { describe, expect, it } from 'vitest';
import { linkCitations } from './components/Brief';

describe('citation linking', () => {
  it('links single and grouped citations but leaves other brackets alone', () => {
    expect(linkCitations('A [S1]. B [S2, S3]. C [S4; S5]. See [Fig 2] and [S6](#x).'))
      .toBe('A [S1](#source-S1). B [S2](#source-S2)[S3](#source-S3). C [S4](#source-S4)[S5](#source-S5). See [Fig 2] and [S6](#x).');
  });
});
