import type { Angle, CelestialBody } from './bodies';

/**
 * The Celestial Atlas interpretations: 10 planets × 4 angles. Written for Wandering (Claude's draft,
 * 20 November 2026), to be reviewed by an astrologer before release. Original text: nothing is
 * copied or closely paraphrased from published astrocartography books.
 *
 * Voice: reflective, warm, never fatalistic. No line is good or bad; each is a quality a place may
 * bring forward. Invitations are questions, not advice.
 */
export const INTERPRETATIONS_VERSION = '2026-11-20-draft';

/** Themes a place can lean towards. Shown as words, never scored. */
export const THEMES = [
  'identity',
  'home',
  'love',
  'connection',
  'creativity',
  'vocation',
  'visibility',
  'learning',
  'communication',
  'courage',
  'growth',
  'adventure',
  'rest',
  'healing',
  'structure',
  'challenge',
  'change',
  'freedom',
  'spirit',
  'depth',
] as const;
export type Theme = (typeof THEMES)[number];

export interface Interpretation {
  /** One line: what the place may bring up. */
  summary: string;
  /** A longer, reflective paragraph. */
  reflection: string;
  /** A question to sit with there. */
  invitation: string;
  themes: readonly Theme[];
}

/** What each angle is about, in plain words. */
export const ANGLE_MEANINGS: Record<Angle, string> = {
  AC: 'Where this planet was rising: how you show up, your energy and first impressions.',
  DC: 'Where this planet was setting: the people you meet and the partnerships you form.',
  MC: 'Where this planet was overhead: your path, your work and how you are seen.',
  IC: 'Where this planet was underfoot: home, roots and your inner life.',
};

/** What each planet stands for, in plain words. */
export const BODY_ESSENCES: Record<CelestialBody, string> = {
  sun: 'vitality, purpose and the self you are growing into',
  moon: 'feelings, belonging and what nourishes you',
  mercury: 'thinking, conversation and curiosity',
  venus: 'love, beauty, pleasure and what you value',
  mars: 'drive, courage and desire',
  jupiter: 'growth, generosity, faith and opportunity',
  saturn: 'commitment, patience and lasting structure',
  uranus: 'change, independence and the unexpected',
  neptune: 'imagination, spirit and the boundless',
  pluto: 'depth, power and transformation',
};

type Table = Record<CelestialBody, Record<Angle, Interpretation>>;

export const INTERPRETATIONS: Table = {
  sun: {
    AC: {
      summary: 'A place where you may feel more like yourself, and more seen for it.',
      reflection:
        'Sun rising lines are often described as places of vitality. You might find your confidence comes more easily here, that people notice you, and that your sense of who you are feels brighter. Some people find it tiring to be so visible; balance shining with rest.',
      invitation: 'What part of yourself would you like to let shine more fully?',
      themes: ['identity', 'visibility', 'courage'],
    },
    DC: {
      summary: 'A place of meaningful meetings, where others may reflect you back to yourself.',
      reflection:
        'Here the Sun was setting, so its light falls on relationships. You may meet people who matter, whether partners, collaborators or mentors, and learn about yourself through them. Notice whether you give your power away or share it.',
      invitation: 'Who helps you see yourself more clearly, and how do you return that?',
      themes: ['connection', 'love', 'identity'],
    },
    MC: {
      summary: 'A place that may light up your sense of purpose and public path.',
      reflection:
        'With the Sun overhead, this line is linked with recognition, direction and work that feels like yours. Ambitions can come into focus here. It can also bring a feeling of being on show; let the purpose matter more than the applause.',
      invitation: 'What would you love your life’s work to say about you?',
      themes: ['vocation', 'visibility', 'identity'],
    },
    IC: {
      summary: 'A place where you may feel rooted, warm and at home in yourself.',
      reflection:
        'The Sun underfoot warms the foundations. Many people associate these lines with a sense of home, family history or a private, steady confidence. It is less about being seen and more about being settled.',
      invitation: 'What does home mean to you, beyond a place?',
      themes: ['home', 'identity', 'rest'],
    },
  },
  moon: {
    AC: {
      summary: 'A place where your feelings may sit closer to the surface.',
      reflection:
        'Moon rising lines are often felt as tender and receptive. You may be more intuitive, more moved by small things, and more open with others. It can be nurturing, and it can feel exposed; gentle routines help.',
      invitation: 'What would you need to feel safe enough to be soft here?',
      themes: ['healing', 'identity', 'rest'],
    },
    DC: {
      summary: 'A place for caring connections and emotional closeness.',
      reflection:
        'With the Moon setting, its light falls on the people around you. Friendships and relationships here may feel familial and nourishing, or bring old patterns of caring to the surface to be understood.',
      invitation: 'How do you like to be cared for, and do you ask for it?',
      themes: ['connection', 'love', 'healing'],
    },
    MC: {
      summary: 'A place where caring, feeling and the public life may meet.',
      reflection:
        'The Moon overhead is linked with being known for how you make people feel. Work that nurtures, serves or connects with a wider public can flourish. Moods may feel more visible; that is part of the honesty here.',
      invitation: 'How might your care for others become part of your path?',
      themes: ['vocation', 'connection', 'healing'],
    },
    IC: {
      summary: 'A place that may feel like a homecoming.',
      reflection:
        'This is one of the most homely lines. Many people describe a sense of belonging, of family, ancestry or simply of feeling held. It can also stir memories, so give yourself room to feel them.',
      invitation: 'What helps you feel that you belong?',
      themes: ['home', 'rest', 'healing'],
    },
  },
  mercury: {
    AC: {
      summary: 'A place where your mind may feel quick, curious and talkative.',
      reflection:
        'Mercury rising lines are linked with alertness and wit. Conversations start easily, you may want to learn the language or the history, and ideas arrive fast. A busy mind also needs quiet; notice when to switch off.',
      invitation: 'What are you most curious about right now?',
      themes: ['communication', 'learning', 'identity'],
    },
    DC: {
      summary: 'A place for lively exchanges and good conversations with others.',
      reflection:
        'Here Mercury colours your meetings: negotiations, collaborations, letters and long talks. You may meet people who sharpen your thinking. Listening matters as much as being heard.',
      invitation: 'Who would you love to have a long conversation with?',
      themes: ['communication', 'connection', 'learning'],
    },
    MC: {
      summary: 'A place where your words and ideas may find an audience.',
      reflection:
        'With Mercury overhead, writing, teaching, speaking, trade and study are often highlighted. It can be a good place to share your thinking. Keep an eye on spreading yourself too thin.',
      invitation: 'What do you know that you would like to share?',
      themes: ['vocation', 'communication', 'learning'],
    },
    IC: {
      summary: 'A place for thinking things through, close to home.',
      reflection:
        'Mercury underfoot is linked with a busy, curious home life: books, conversations at the table, working from home. It can also bring reflection on your family stories and how you learned to think.',
      invitation: 'Which stories from your past are you still telling yourself?',
      themes: ['learning', 'home', 'communication'],
    },
  },
  venus: {
    AC: {
      summary: 'A place where you may feel attractive, at ease and drawn to beauty.',
      reflection:
        'Venus rising lines are associated with charm and pleasure. You may enjoy how you look and feel here, notice art and design everywhere, and find people warm towards you. Enjoy it, and notice the pull towards indulgence.',
      invitation: 'What beauty would you like to bring into your everyday life?',
      themes: ['love', 'creativity', 'identity'],
    },
    DC: {
      summary: 'A place often linked with romance and harmonious partnerships.',
      reflection:
        'This is the line many people look for first. Venus setting is associated with meeting partners, deepening love and easy collaboration. Love is never guaranteed by a place; it may simply feel more possible here.',
      invitation: 'What do you truly value in the people you let close?',
      themes: ['love', 'connection'],
    },
    MC: {
      summary: 'A place where creativity and grace may shape your path.',
      reflection:
        'Venus overhead is linked with being appreciated, and with work in the arts, design, beauty, hospitality or diplomacy. It can bring popularity; let it rest on what you genuinely love doing.',
      invitation: 'How could your work be more beautiful, to you?',
      themes: ['creativity', 'vocation', 'visibility'],
    },
    IC: {
      summary: 'A place for a lovely home and a peaceful inner life.',
      reflection:
        'Venus underfoot is associated with comfort, a home you enjoy making, and harmony in the family. It is a gentle line for resting and creating a nest.',
      invitation: 'What would make the place you live feel more like you?',
      themes: ['home', 'love', 'rest'],
    },
  },
  mars: {
    AC: {
      summary: 'A place of energy, courage and getting things moving.',
      reflection:
        'Mars rising lines are linked with drive, physical vitality and boldness. You may feel braver here and more ready to act. The same fire can bring impatience or friction; move it through your body, sport or a project.',
      invitation: 'What have you been waiting to begin?',
      themes: ['courage', 'adventure', 'identity'],
    },
    DC: {
      summary: 'A place of passionate meetings, and sometimes of sparks with others.',
      reflection:
        'Mars setting brings energy into relationships: attraction, competition, honest disagreement. People here may challenge you, and you them. Directness can clear the air when it is kind.',
      invitation: 'How do you handle conflict, and how would you like to?',
      themes: ['connection', 'challenge', 'courage'],
    },
    MC: {
      summary: 'A place for ambition, initiative and visible effort.',
      reflection:
        'Mars overhead is associated with drive in your work and public life: leading, building, competing, standing up for something. It rewards effort; watch for burnout and needless battles.',
      invitation: 'What are you willing to work hard for?',
      themes: ['vocation', 'courage', 'challenge'],
    },
    IC: {
      summary: 'A place that may stir up energy at home and in your roots.',
      reflection:
        'Mars underfoot is linked with an active home life: renovating, moving, family dynamics coming to the surface. It can be a place to find your inner strength, and a place where old anger asks to be understood.',
      invitation: 'What gives you strength when no one is watching?',
      themes: ['home', 'courage', 'challenge'],
    },
  },
  jupiter: {
    AC: {
      summary: 'A place of optimism, generosity and feeling expansive.',
      reflection:
        'Jupiter rising lines are often described as lucky. You may feel more hopeful and open, and find that people meet you warmly. Growth comes easily; so can overdoing it.',
      invitation: 'Where in your life are you ready to grow?',
      themes: ['growth', 'adventure', 'identity'],
    },
    DC: {
      summary: 'A place for generous friends, mentors and partners.',
      reflection:
        'Jupiter setting is associated with meeting people who open doors, share wisdom or widen your world. Partnerships may feel supportive. Notice what you have to offer in return.',
      invitation: 'Who has widened your world, and whose world could you widen?',
      themes: ['connection', 'growth', 'love'],
    },
    MC: {
      summary: 'A place often linked with opportunity and recognition in your path.',
      reflection:
        'Jupiter overhead is associated with expansion in work and reputation: teaching, publishing, travel, law or any calling with meaning. It can feel like the door is open; walk through with purpose.',
      invitation: 'If you trusted that things could go well, what would you attempt?',
      themes: ['vocation', 'growth', 'visibility'],
    },
    IC: {
      summary: 'A place for a generous home and a sense of inner abundance.',
      reflection:
        'Jupiter underfoot is linked with a spacious, welcoming home and a feeling of having enough. It can also bring growth through family, faith or heritage.',
      invitation: 'What already feels abundant in your life?',
      themes: ['home', 'growth', 'spirit'],
    },
  },
  saturn: {
    AC: {
      summary: 'A place for seriousness, discipline and slow, lasting growth.',
      reflection:
        'Saturn rising lines can feel heavy at first, asking for patience and responsibility. Many people find they mature here, build stamina and earn real respect. It is a teacher’s line, not a punishment.',
      invitation: 'What are you ready to commit to for the long term?',
      themes: ['structure', 'challenge', 'growth'],
    },
    DC: {
      summary: 'A place for committed, serious relationships, and lessons in them.',
      reflection:
        'Saturn setting is associated with loyalty, contracts and relationships that ask you to show up. Some find steady, lasting partners here; others meet the patterns that keep them guarded.',
      invitation: 'What does commitment mean to you, and what does it ask of you?',
      themes: ['connection', 'structure', 'challenge'],
    },
    MC: {
      summary: 'A place where effort may become authority and achievement.',
      reflection:
        'Saturn overhead is linked with responsibility in your work: building something lasting, taking on leadership, being judged on results. Success here is often slow and well earned.',
      invitation: 'What would you like to have built in ten years’ time?',
      themes: ['vocation', 'structure', 'challenge'],
    },
    IC: {
      summary: 'A place for laying foundations and facing family history.',
      reflection:
        'Saturn underfoot is associated with putting down roots carefully: buying a home, caring for elders, or understanding what you inherited. It can feel sober; it can also make you deeply steady.',
      invitation: 'What foundation would you like to build under your life?',
      themes: ['home', 'structure', 'depth'],
    },
  },
  uranus: {
    AC: {
      summary: 'A place of freedom, surprise and reinventing yourself.',
      reflection:
        'Uranus rising lines are linked with independence and change. You may feel restless, inventive and unlike your usual self. It can be exhilarating and unsettling; let some things be unplanned.',
      invitation: 'Which version of you have you not yet tried?',
      themes: ['freedom', 'change', 'identity'],
    },
    DC: {
      summary: 'A place of unusual meetings and relationships that give each other space.',
      reflection:
        'Uranus setting is associated with surprising people: sudden friendships, unconventional partners, connections that change your outlook. Closeness here often needs room to breathe.',
      invitation: 'How much freedom do you need in the relationships you love?',
      themes: ['connection', 'freedom', 'change'],
    },
    MC: {
      summary: 'A place for unconventional paths and sudden turns in your work.',
      reflection:
        'Uranus overhead is linked with innovation, technology, activism and career changes that come out of nowhere. It suits original work; it rarely suits staying still.',
      invitation: 'What would you do if you didn’t have to fit in?',
      themes: ['vocation', 'change', 'freedom'],
    },
    IC: {
      summary: 'A place where home may be unusual, changeable or freeing.',
      reflection:
        'Uranus underfoot is associated with unsettled or unconventional homes: moves, shared houses, unusual ways of living. It can free you from old family expectations.',
      invitation: 'Which family expectations are you ready to put down?',
      themes: ['home', 'freedom', 'change'],
    },
  },
  neptune: {
    AC: {
      summary: 'A place of dreaminess, sensitivity and imagination.',
      reflection:
        'Neptune rising lines are linked with being porous to atmosphere: art, music, spirituality and other people’s moods. It can be inspiring and also blurry. Grounding habits keep the magic kind.',
      invitation: 'What do you imagine when you let your mind wander?',
      themes: ['spirit', 'creativity', 'identity'],
    },
    DC: {
      summary: 'A place of soulful, idealistic connections.',
      reflection:
        'Neptune setting is associated with romantic, spiritual or compassionate relationships. People here may feel like soulmates. Seeing them clearly, as they are, keeps the connection true.',
      invitation: 'Where do you tend to see others as you wish them to be?',
      themes: ['love', 'spirit', 'connection'],
    },
    MC: {
      summary: 'A place for creative, healing or spiritual work.',
      reflection:
        'Neptune overhead is linked with callings in art, film, music, care and spirit, and with a public image that is hard to pin down. Inspiration flows; practical structure helps it land.',
      invitation: 'What work would feel like a calling rather than a job?',
      themes: ['vocation', 'creativity', 'spirit'],
    },
    IC: {
      summary: 'A place for retreat, reflection and spiritual roots.',
      reflection:
        'Neptune underfoot is associated with homes by water, quiet sanctuaries and a sense of the sacred in everyday life. It can also stir longing for a home that exists only in memory.',
      invitation: 'Where do you feel most at peace?',
      themes: ['rest', 'spirit', 'home'],
    },
  },
  pluto: {
    AC: {
      summary: 'A place of intensity, where you may change deeply.',
      reflection:
        'Pluto rising lines are linked with transformation and personal power. Time here can feel profound: shedding old selves, facing fears, discovering your strength. Go gently; depth takes time.',
      invitation: 'What are you ready to let go of?',
      themes: ['change', 'depth', 'identity'],
    },
    DC: {
      summary: 'A place for powerful, transforming relationships.',
      reflection:
        'Pluto setting is associated with intense connections that change you: deep love, strong bonds, sometimes power struggles. Honesty and boundaries let the intensity be healing.',
      invitation: 'Which relationship has changed you most, and how?',
      themes: ['connection', 'depth', 'change'],
    },
    MC: {
      summary: 'A place where your path may take on depth and influence.',
      reflection:
        'Pluto overhead is linked with work that transforms: research, healing, finance, leadership in a crisis. It can bring influence and also scrutiny. Use power for what matters.',
      invitation: 'What would you most like to change in the world?',
      themes: ['vocation', 'depth', 'change'],
    },
    IC: {
      summary: 'A place for going to the roots and renewing them.',
      reflection:
        'Pluto underfoot is associated with deep inner work: family secrets surfacing, healing what was inherited, ending one chapter of home life to begin another. It can be heavy and also freeing.',
      invitation: 'What would you like to heal in your family story?',
      themes: ['home', 'depth', 'healing'],
    },
  },
};

/** Said wherever the Celestial Atlas interprets a place (proposal §4.4). */
export const DISCLAIMER =
  'Astrocartography is a symbolic and reflective practice, not a science. Use it for inspiration and self-reflection, not for decisions about health, money, safety or relationships.';
