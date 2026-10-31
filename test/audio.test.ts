import { describe, expect, it } from 'vitest';
import { audioIndex, parseRange } from '../src/routes/audio';

describe('parseRange', () => {
  it('parses open, closed and suffix ranges', () => {
    expect(parseRange('bytes=0-', 1000)).toEqual({ offset: 0, length: 1000 });
    expect(parseRange('bytes=100-199', 1000)).toEqual({ offset: 100, length: 100 });
    expect(parseRange('bytes=-200', 1000)).toEqual({ offset: 800, length: 200 });
    expect(parseRange('bytes=900-5000', 1000)).toEqual({ offset: 900, length: 100 });
  });
  it('rejects missing, malformed and unsatisfiable ranges', () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange('bytes=-', 1000)).toBeNull();
    expect(parseRange('items=0-1', 1000)).toBeNull();
    expect(parseRange('bytes=2000-', 1000)).toBeNull();
    expect(parseRange('bytes=-0', 1000)).toBeNull();
  });
});

describe('audioIndex', () => {
  it('maps "<Artist> - <Album> - NN Title" files, whatever the folder is called', () => {
    const keys = [
      'Demonstration Of Force/Manacle - Demonstration Of Force - 01 No Fear To Persevere.mp3',
      'Demonstration Of Force/Manacle - Demonstration Of Force - 03 Live (In The Moment).mp3',
      "No Fear To Perservere/Manacle - No Fear To Persevere - 03 Journey's End.mp3",
      'No Fear To Perservere/Manacle - No Fear To Persevere - 04 Live Fast, Die Fast.mp3',
    ];
    expect(audioIndex(keys)).toEqual({
      'demonstration-of-force/1': '/audio/Demonstration%20Of%20Force/Manacle%20-%20Demonstration%20Of%20Force%20-%2001%20No%20Fear%20To%20Persevere.mp3',
      'demonstration-of-force/3': '/audio/Demonstration%20Of%20Force/Manacle%20-%20Demonstration%20Of%20Force%20-%2003%20Live%20(In%20The%20Moment).mp3',
      'no-fear-to-persevere/3': "/audio/No%20Fear%20To%20Perservere/Manacle%20-%20No%20Fear%20To%20Persevere%20-%2003%20Journey's%20End.mp3",
      'no-fear-to-persevere/4': '/audio/No%20Fear%20To%20Perservere/Manacle%20-%20No%20Fear%20To%20Persevere%20-%2004%20Live%20Fast%2C%20Die%20Fast.mp3',
    });
  });

  it('maps "<folder>/NN.mp3" files by folder name', () => {
    expect(audioIndex(['demonstration-of-force/01.mp3', 'No Fear To Persevere/6 Stand Tall.m4a'])).toEqual({
      'demonstration-of-force/1': '/audio/demonstration-of-force/01.mp3',
      'no-fear-to-persevere/6': '/audio/No%20Fear%20To%20Persevere/6%20Stand%20Tall.m4a',
    });
  });

  it('ignores files it cannot place', () => {
    expect(audioIndex(['notes.txt', 'loose.mp3', '01.mp3', 'Album/cover.jpg', 'Album/Bonus Track.mp3'])).toEqual({});
  });
});
