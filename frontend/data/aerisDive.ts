import { WorkbenchTab } from '../types/mindora';

export interface AerisWaterRegion {
  top: number;
  halfWidth: number;
  widening: number;
}

export interface AerisPicture {
  number: number; // 1..33
  title: string;
  line: string;
  height: number;
  fileName: string;
  linkedTab: WorkbenchTab;
  water?: AerisWaterRegion;
}

export interface AerisChapter {
  index: number;
  label: string;
  line1: string;
  line2: string;
  fromPic: number;
  toPic: number;
}

export const AERIS_CHAPTERS: AerisChapter[] = [
  {
    index: 0,
    label: '01 · Perspective',
    line1: 'Zoom Out',
    line2: 'See Clearly',
    fromPic: 1,
    toPic: 17,
  },
  {
    index: 1,
    label: '02 · Connections',
    line1: 'Follow',
    line2: 'Every Link',
    fromPic: 18,
    toPic: 21,
  },
  {
    index: 2,
    label: '03 · Grounding',
    line1: 'Every Thought',
    line2: 'Connected',
    fromPic: 22,
    toPic: 28,
  },
  {
    index: 3,
    label: '04 · Clarity',
    line1: 'Arrive at',
    line2: 'Next Action',
    fromPic: 29,
    toPic: 33,
  },
];

export const AERIS_PICTURES: AerisPicture[] = [
  {
    number: 1,
    title: 'Open Horizon',
    line: 'Long-range life perspective',
    height: 3,
    linkedTab: 'review',
    fileName:
      'hf_20261127_103446_39e5a1bc-2fa3-48d5-aca2-a97e1a815f3c.c4e94cc146d2bd7587499732b90e3a48c6e6bf4eda81f4b94c1fbc11d1091133.png',
    water: { top: 0.59, halfWidth: 1.0, widening: 0.0 },
  },
  {
    number: 2,
    title: 'Emerging Signal',
    line: 'Patterns across the bay',
    height: 14,
    linkedTab: 'graph',
    fileName:
      'hf_20261127_103440_b28d0ac0-0910-4f65-b668-d4bead225635.ae3366e27f4bd0f5691e803b2db940b2de607c9ef66debcc00a132d3439c68eb.png',
    water: { top: 0.675, halfWidth: 1.0, widening: 0.0 },
  },
  {
    number: 3,
    title: 'Context Shoreline',
    line: 'Where goals meet action',
    height: 46,
    linkedTab: 'intentions',
    fileName:
      'hf_20261127_103431_99a9afa1-01cb-4840-aad7-826a42cbdca4.8d2575e36404ef67ab4c740df8fab43a4ab592e17fa60c5f0c61754a92151584.png',
    water: { top: 0.835, halfWidth: 1.0, widening: 0.0 },
  },
  {
    number: 4,
    title: 'Memory Spire',
    line: '52 layers of lived history',
    height: 150,
    linkedTab: 'graph',
    fileName:
      'hf_20261127_103423_26f27d31-ec6d-43d8-9693-74718fc3dc21.c0e8028a5e1a7932c7d5716afd6e325b214bf37e613ee9d7f902fdcbb1804e27.png',
  },
  {
    number: 5,
    title: 'Elevated Crown',
    line: 'Weekly synthesis overview',
    height: 234,
    linkedTab: 'review',
    fileName:
      'hf_20261127_103415_609887b7-dde0-4583-a14b-ba58b7be63c7.449711641320bf42bdb79b0f42f47568b22911a3dcf154028de8af86e34eb3ae.png',
  },
  {
    number: 6,
    title: 'Still Reflection',
    line: 'Calm check-in at the summit',
    height: 212,
    linkedTab: 'intentions',
    fileName:
      'hf_20261127_103409_1673393f-ca7b-43a8-9cc5-d94b67b36524.f72ce73207e157336b216f5620f437129ee5502d0bc4f8f82c28ac20f49ba471.png',
    water: { top: 0.735, halfWidth: 0.24, widening: 1.05 },
  },
  {
    number: 7,
    title: 'Glass Threshold',
    line: 'Stepping inside your context',
    height: 212,
    linkedTab: 'capture',
    fileName:
      'hf_20261127_102504_9eb4d1f7-b5ce-4c86-b953-9b9d9f4c1b26.0bdd8a1a3b8a34791211c38c9187ba9813ba6709dd31009cb92053db315871e8.png',
  },
  {
    number: 8,
    title: 'Context Lounge',
    line: 'Active intentions & focus',
    height: 212,
    linkedTab: 'intentions',
    fileName:
      'hf_20261127_103401_c60a4fd1-b56c-4e70-b4ec-8f8d10eb5e78.6ba8af55c6b59d1142294bddb1b26efc7ab3b08b08db4339f8a65038553bf88e.png',
  },
  {
    number: 9,
    title: 'Travertine Portal',
    line: 'Intention to evidence',
    height: 212,
    linkedTab: 'ai',
    fileName:
      'hf_20261127_103353_3d928954-7c51-4e5b-b69c-53a088732844.9291bd559803c3f14e9454d749180306ef620f1a8ecdb260d2c3c201a1647d3f.png',
  },
  {
    number: 10,
    title: 'Dialogue Table',
    line: 'Evidence-backed AI inquiry',
    height: 212,
    linkedTab: 'ai',
    fileName:
      'hf_20261127_103346_2f9425fe-8f9f-4fcc-92c8-ff52e32a0fc5.b2d601c7813d50e33abe2983722ed2d3db7855a5495cd29c62c7b30975826580.png',
  },
  {
    number: 11,
    title: 'Bronze Partition',
    line: 'Decisions to corridor',
    height: 212,
    linkedTab: 'control',
    fileName:
      'hf_20261127_103341_d3c9bbae-afb7-4858-9d45-0d2966f5a494.77e889da7fa02ef020ce490799f7c168d77b41a7539742dfbf83355dbeee3329.png',
  },
  {
    number: 12,
    title: 'Memory Gallery',
    line: 'Curated life artifacts',
    height: 212,
    linkedTab: 'graph',
    fileName:
      'hf_20261127_103334_00750ec4-99ed-4b5e-a538-550060a67502.041b258acf4a373dfbe53c5ac44a654dcd80383d29c7939abf345519b40901ad.png',
  },
  {
    number: 13,
    title: 'Archive Threshold',
    line: 'Structured record ledger',
    height: 212,
    linkedTab: 'control',
    fileName:
      'hf_20261127_103328_5a5f7ff9-f244-4e6d-9875-728ec5388c05.0cb20612a8c336cb197200088b1c3589f7fb6b522fa6355201a35a5516983d1f.png',
  },
  {
    number: 14,
    title: 'Knowledge Library',
    line: 'Indexed notes & themes',
    height: 212,
    linkedTab: 'review',
    fileName:
      'hf_20261127_103321_c14b5a5c-82b6-48a0-89d6-7f84708e7e04.aa8d0acc27b9dae373c13c542bed30a5aaaa5b69332244d10208d0fc60c47c49.png',
  },
  {
    number: 15,
    title: 'Inner Passage',
    line: 'Archive to focus suite',
    height: 212,
    linkedTab: 'intentions',
    fileName:
      'hf_20261127_103315_e3640c3e-4a2e-4e6f-8254-16efdc1ff463.8716d8af271b7f31ae7de1345b2a7df5c90defc08410746e44b3bab85ce1bab1.png',
  },
  {
    number: 16,
    title: 'Deep Work Suite',
    line: '08:30 protected focus block',
    height: 212,
    linkedTab: 'intentions',
    fileName:
      'hf_20261127_103307_a41621af-980c-4180-9232-e2fd9e3119e0.ed3c1bda28948abd99586c0602520bb8ad8cb91ae00aa2bba1f0ee631ba086dd.png',
  },
  {
    number: 17,
    title: 'Horizon Balcony',
    line: 'Open to wider context',
    height: 212,
    linkedTab: 'graph',
    fileName:
      'hf_20261127_103302_3256e3b1-c800-4a6c-95ad-eacaedc5b44b.6156a6d7066f14ce859f11559ab80dda1ee8d3b7ddbda19f96d7a60076e9e765.png',
  },
  {
    number: 18,
    title: 'Timeline Valley',
    line: 'Linking past & present',
    height: 204,
    linkedTab: 'graph',
    fileName:
      'hf_20261127_103255_4a21f703-5572-4505-aaba-5ab6333c00d9.27ef53e9b4199e349b17d9325b049ee646599e1fd6fa536185a6e09107a7c32a.png',
  },
  {
    number: 19,
    title: 'Priority Ridge',
    line: 'Spotting drift across weeks',
    height: 168,
    linkedTab: 'review',
    fileName:
      'hf_20261127_103249_5386266d-8f7e-4c97-94fc-b062cefcfa59.8faffc69f496e4debdd710671edc619532e9d0ffcf0af30af5cb6d4527b1ad4f.png',
  },
  {
    number: 20,
    title: 'Anchored Grounds',
    line: 'Projects & collaborators',
    height: 96,
    linkedTab: 'graph',
    fileName:
      'hf_20261127_103243_ad090375-a654-4851-83b4-b26b90eb27a9.c20bc1fa80f64f1ad336ecccdf5310128a82e4bb437c0e94f17d511bcc4e274f.png',
  },
  {
    number: 21,
    title: 'Context Sanctuary',
    line: 'Private by default',
    height: 44,
    linkedTab: 'control',
    fileName:
      'hf_20261127_103236_99475e3a-d4ab-47ca-9945-f4b21aafe62e.065f0039bffc1ab74730bf462418842af5a34e2fbae61f527a125293107a4569.png',
  },
  {
    number: 22,
    title: 'Open Threshold',
    line: 'Zero hidden scraping',
    height: 42,
    linkedTab: 'control',
    fileName:
      'hf_20261127_103223_6002d5b4-d51c-450c-87c1-44d5090bc5d4.9bc66429a612d621eb0c41221100b8027d8db0231bfbf6056d632f6ca8e9207c.png',
  },
  {
    number: 23,
    title: 'Entry Atrium',
    line: 'Instant thought capture',
    height: 42,
    linkedTab: 'capture',
    fileName:
      'hf_20261127_103216_3b404b5b-581b-417d-a05a-26545aa2f8bb.563cae22dc1bdb146848414e5136f84b815a9878b2091c7c6bc916b8740cb5e0.png',
  },
  {
    number: 24,
    title: 'Courtyard Portal',
    line: 'Capture to connection',
    height: 42,
    linkedTab: 'capture',
    fileName:
      'hf_20261127_103209_4170fd84-8e5c-47c9-b789-1f2d154d103a.f2e0f08b4230f4dbc7b8fc250295c9d88495baaddfd53a725369554cf5bc02b4.png',
  },
  {
    number: 25,
    title: 'Reflecting Pool',
    line: 'Truth vs assumption',
    height: 42,
    linkedTab: 'ai',
    fileName:
      'hf_20261127_103203_50a076f1-d8f7-40e4-ab36-0eb82f5fdbc9.116cbbde90a17ede5704100456896343237b0cda7696310feb04d9e04f9975c5.png',
  },
  {
    number: 26,
    title: 'Quiet Loggia',
    line: 'Explicit memory control',
    height: 42,
    linkedTab: 'control',
    fileName:
      'hf_20261127_103155_bc51a92b-9f5f-4af0-9fc6-84abfc30e1ca.24a7e1cea248c88bd56419b7619ce1db324349720799128b47a9a1898e0b1fa9.png',
  },
  {
    number: 27,
    title: 'Synthesis Salon',
    line: 'Weekly themes distilled',
    height: 42,
    linkedTab: 'review',
    fileName:
      'hf_20261127_103149_9c415bc5-709e-42e1-9ad3-5266a1a14cc6.cec9755c9e7b73f9212092dbbc0716c591380b7ea6d1a1d7aed4cff9d0ad6225.png',
  },
  {
    number: 28,
    title: 'Open Doors',
    line: 'Clean JSON portability',
    height: 42,
    linkedTab: 'control',
    fileName:
      'hf_20261127_103140_fce451c0-31d1-43c6-899f-b186b84224e3.b6b486a4dd3f5e09b0985d77506799e516b8871ada3a991c752678b0677158b7.png',
  },
  {
    number: 29,
    title: 'Milestone Steps',
    line: 'Turning insight into action',
    height: 30,
    linkedTab: 'intentions',
    fileName:
      'hf_20261127_103134_58cdac9d-4ee1-404d-9d77-da1eec44a0b5.cfa4454e6b5afeddc7d0ca0f7b2fd783ac703d8846c7531c5803181ab0788e46.png',
  },
  {
    number: 30,
    title: 'The Pier',
    line: '45-minute starter build',
    height: 4,
    linkedTab: 'intentions',
    fileName:
      'hf_20261127_103127_bb602cee-b9e9-4d89-9923-d93125f25a0b.75fd6e7123b61ba4f43dd4548837cf87a5461c4262b8e910d0c0fc5a32b55060.png',
  },
  {
    number: 31,
    title: 'Clarity Pavilion',
    line: 'Cited decisions, zero noise',
    height: 3,
    linkedTab: 'ai',
    fileName:
      'hf_20261127_103116_5b7a60c4-e3a1-4f13-82fc-37c5a6da17fd.afd28714cdcf654ce94fcc08e1f121975f0492bdcc64ee5e22f49a1d8c8ed594.png',
  },
  {
    number: 32,
    title: 'Study Window',
    line: 'Grounded in your records',
    height: 3,
    linkedTab: 'capture',
    fileName:
      'hf_20261127_103107_57e9046f-b610-4bb7-9c04-b3913e47664c.b7fd69581b6795aa6e08d328111a4aa018e06a529704855abd447603fa5b6a41.png',
  },
  {
    number: 33,
    title: 'Horizon Return',
    line: 'Think ahead, act clearly',
    height: 3,
    linkedTab: 'review',
    fileName:
      'hf_20261127_103100_88dafdaa-1c9d-4ecd-a103-c126598e53c1.64513799efced4d90c8377d5a497ba892f84b488a6851ee64127e6a07b6501ae.png',
  },
];

export type AerisResolutionTier = 512 | 1024 | 2048 | 4096;

const QUALITY_BY_SIZE: Record<AerisResolutionTier, number> = {
  512: 72,
  1024: 80,
  2048: 78,
  4096: 74,
};

export function getAerisImageUrl(
  pictureIndexZeroBased: number,
  width: AerisResolutionTier
): string {
  const count = AERIS_PICTURES.length;
  const wrapped = ((pictureIndexZeroBased % count) + count) % count;
  const file = AERIS_PICTURES[wrapped].fileName;
  const master = `https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/${file}`;
  return `https://images.higgs.ai/?default=1&output=webp&url=${encodeURIComponent(
    master
  )}&w=${width}&q=${QUALITY_BY_SIZE[width]}`;
}
