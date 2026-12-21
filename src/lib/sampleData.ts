import { normalizeArtistKey } from "./db";
import type { ArtistProfile, ListeningLog, VinylRecord, WishlistItem } from "../types/vinyl";

const BASE_PREFIX = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");

export const EMPTY_SLEEVE_IMAGE = `${BASE_PREFIX}/src/assets/images/empty_turntable_sleeve_1795833185730.jpg`;

export function buildSampleCollection(): {
  vinyls: VinylRecord[];
  logs: ListeningLog[];
  artists: ArtistProfile[];
  wishlist: WishlistItem[];
} {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  const vinyls: VinylRecord[] = [
    {
      id: "sample_vinyl_art_blakey",
      title: "At the Jazz Corner of the World",
      artist: "Art Blakey",
      year: "1959",
      genre: "Jazz",
      label: "Blue Note",
      format: '12" LP · 33⅓ RPM',
      moodTags: ["硬波普现场", "热力鼓点", "铜管对话", "深夜微醺"],
      keyTracks: ["Close Your Eyes", "Chicken an' Dumplins", "Moanin'"],
      coverImage: `${BASE_PREFIX}/src/assets/images/sample_jazz_cobalt_1795833184616.jpg`,
      playCount: 9,
      lastPlayedAt: now - 3 * 60 * 60 * 1000,
      createdAt: now - 21 * day,
      notes: "1959 年 Birdland 俱乐部现场录音，鼓声与小号张力极强。",
    },
    {
      id: "sample_vinyl_tatsuro",
      title: "For You",
      artist: "Tatsuro Yamashita",
      year: "1982",
      genre: "City Pop",
      label: "AIR / RVC",
      format: '12" LP · 33⅓ RPM',
      moodTags: ["海风放克", "东京夏夜", "清亮吉他", "律动贝斯"],
      keyTracks: ["Sparkle", "Music Book", "Loveland, Island"],
      coverImage: `${BASE_PREFIX}/src/assets/images/sample_citypop_sunset_1795833185065.jpg`,
      playCount: 14,
      lastPlayedAt: now - 1 * day,
      createdAt: now - 14 * day,
      notes: "周末午后阳光下必放的盘，开场 Sparkle 的电吉他扫弦极具辨识度。",
    },
    {
      id: "sample_vinyl_nils_frahm",
      title: "Spaces",
      artist: "Nils Frahm",
      year: "2013",
      genre: "Electronic",
      label: "Erased Tapes",
      format: '2×12" LP · 33⅓ RPM',
      moodTags: ["新古典氛围", "温暖磁带", "专注夜间", "钢琴与合成器"],
      keyTracks: ["Says", "For - Peter - Toilet Brushes - More", "Hammers"],
      coverImage: `${BASE_PREFIX}/src/assets/images/sample_ambient_minimal_1795833184912.jpg`,
      playCount: 6,
      lastPlayedAt: now - 2 * day,
      createdAt: now - 9 * day,
      notes: "阅读与夜间工作时的背景神盘，Says 的渐进脉冲非常沉浸。",
    },
    {
      id: "sample_vinyl_curtis",
      title: "Curtis",
      artist: "Curtis Mayfield",
      year: "1970",
      genre: "Soul / R&B",
      label: "Curtom",
      format: '12" LP · 33⅓ RPM',
      moodTags: ["芝加哥灵魂乐", "温暖假音", "管弦律动", "模拟厚实感"],
      keyTracks: ["Move On Up", "(Don't Worry) If There's a Hell Below", "The Makings of You"],
      coverImage: `${BASE_PREFIX}/src/assets/images/sample_soul_groove_1795833185352.jpg`,
      playCount: 4,
      lastPlayedAt: now - 5 * day,
      createdAt: now - 4 * day,
      notes: "B 面开篇 Move On Up 能量满满，黑胶底噪与铜管融合极佳。",
    },
  ];

  const logs: ListeningLog[] = [
    {
      id: "sample_log_1",
      vinylId: "sample_vinyl_art_blakey",
      playedAt: now - 3 * 60 * 60 * 1000,
      note: "晚饭后搭配单品咖啡聆听 A 面，动态范围依然震撼。",
    },
    {
      id: "sample_log_2",
      vinylId: "sample_vinyl_tatsuro",
      playedAt: now - 1 * day,
      note: "傍晚窗边放完整张，心情瞬间明朗。",
    },
    {
      id: "sample_log_3",
      vinylId: "sample_vinyl_nils_frahm",
      playedAt: now - 2 * day,
      note: "深夜雨天循环 Says。",
    },
    {
      id: "sample_log_4",
      vinylId: "sample_vinyl_tatsuro",
      playedAt: now - 4 * day,
    },
    {
      id: "sample_log_5",
      vinylId: "sample_vinyl_curtis",
      playedAt: now - 5 * day,
      note: "清晨唤醒黑胶。",
    },
  ];

  const artists: ArtistProfile[] = [
    {
      artistKey: normalizeArtistKey("Art Blakey"),
      name: "Art Blakey",
      origin: "美国 · 1919–1990",
      primaryGenres: ["Hard Bop", "Jazz", "Bebop"],
      biography: [
        "Art Blakey（1919–1990）是爵士乐史上最具影响力的鼓手与乐队领袖之一，也是硬波普（Hard Bop）流派的核心奠基人。他以极具爆发力的踩镲滚奏、厚重有力的底鼓重音以及充满非洲节奏律动的压轴式独奏著称。",
        "1954 年，Art Blakey 与钢琴家 Horace Silver 共同组建了传奇乐队 The Jazz Messengers（爵士信使）。此后长达三十余年间，这支乐队成为了爵士界最著名的“天才摇篮”，Lee Morgan、Wayne Shorter、Freddie Hubbard、Wynton Marsalis 等几代大师均在此历练成名。",
        "与 Blue Note 唱片厂牌长达十余年的深度合作，为黑胶收藏界留下了无数音质与封面美学俱佳的经典名盘。他始终坚持“爵士乐是让听众快乐、让灵魂起舞的音乐”，其现场录音至今仍是模拟声场爱好者的试音标杆。",
      ],
      milestones: [
        {
          year: "1944",
          title: "加入 Billy Eckstine 大乐队",
          description: "与 Dizzy Gillespie、Charlie Parker 等大师同台，正式投身波普爵士浪潮。",
        },
        {
          year: "1954",
          title: "Blue Note 鸟巢现场与爵士信使诞生",
          description: "录制《A Night at Birdland》，确立 The Jazz Messengers 的乐队雏形与硬波普声响。",
        },
        {
          year: "1958",
          title: "经典名盘《Moanin'》发行",
          description: "携手 Lee Morgan 与 Benny Golson 录制同名曲目，成为硬波普史上的不朽图腾。",
        },
        {
          year: "1961–1964",
          title: "Wayne Shorter 黄金编曲期",
          description: "产出《Mosaic》《Free for All》等作品，融合调式爵士与犀利摇摆节奏。",
        },
      ],
      discography: [
        {
          id: "ab_1",
          title: "A Night at Birdland Vol. 1",
          year: "1954",
          type: "现场专辑",
          description: "硬波普现场录音的开山之作，Clifford Brown 贡献了惊艳小号独奏。",
        },
        {
          id: "ab_2",
          title: "Moanin'",
          year: "1958",
          type: "录音室专辑",
          description: "Blue Note 必收镇宅盘，每一轨都充满教堂福音式的摇摆律动。",
        },
        {
          id: "ab_3",
          title: "At the Jazz Corner of the World",
          year: "1959",
          type: "现场专辑",
          description: "Lee Morgan 与 Hank Mobley 领衔，捕捉了纽约爵士现场的炽热呼吸。",
        },
        {
          id: "ab_4",
          title: "The Big Beat",
          year: "1960",
          type: "录音室专辑",
          description: "Wayne Shorter 首次全盘参与，开启爵士信使新一轮黄金创作期。",
        },
        {
          id: "ab_5",
          title: "A Night in Tunisia",
          year: "1961",
          type: "录音室专辑",
          description: "非洲拉丁敲击感与硬波普铜管的完美碰撞。",
        },
        {
          id: "ab_6",
          title: "Mosaic",
          year: "1961",
          type: "录音室专辑",
          description: "三管齐鸣阵容的巅峰之作，编曲层次极为丰富。",
        },
        {
          id: "ab_7",
          title: "Caravan",
          year: "1963",
          type: "录音室专辑",
          description: "Riverside 时期代表作，开场鼓独奏堪称黑胶低频测试经典。",
        },
        {
          id: "ab_8",
          title: "Free for All",
          year: "1965",
          type: "录音室专辑",
          description: "爵士信使史上最狂放、能量密度最高的录音室专辑之一。",
        },
      ],
      updatedAt: now - 5 * day,
    },
  ];

  const wishlist: WishlistItem[] = [
    {
      id: "sample_wish_1",
      title: "Moanin'",
      artist: "Art Blakey",
      year: "1958",
      genre: "Jazz",
      label: "Blue Note",
      reason: "你在《At the Jazz Corner of the World》中非常偏爱 Art Blakey 的硬波普现场张力，这张录音室巅峰作不容错过。",
      inspiredBy: "与你常听的《At the Jazz Corner of the World》同源",
      keyTracks: ["Moanin'", "Are You Real", "Along Came Betty"],
      addedAt: now - 2 * day,
    },
  ];

  return { vinyls, logs, artists, wishlist };
}
