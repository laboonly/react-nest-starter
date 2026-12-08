export const statuses = {
  sent: '简历已发送',
  reviewing: '负责人评估中',
  interview: '面试中',
  offer: '已获 Offer',
  rejected: '未通过',
  paused: '暂缓',
} as const;

export type ApplicationStatus = keyof typeof statuses;

export type Application = {
  id: string;
  company: string;
  contacts: string;
  position: string;
  salary: string;
  lastContact: string;
  followUp: string;
  status: ApplicationStatus;
  notes: string;
  archived: boolean;
};

// Dates are conversation-list activity dates, not verified resume-send timestamps.
export const initialApplications: Application[] = [
  {
    id: 'boss-nile',
    company: '尼罗河',
    contacts: '宋女士 · HR',
    position: '后端开发工程师（Go 方向／双休／包吃）',
    salary: '16–25K',
    lastContact: '2026-10-28',
    followUp: '',
    status: 'reviewing',
    notes: '深圳。已确认附件简历发送成功；HR 回复已收到，将发给负责人查看，合适后联系。该岗位为 Go 后端方向，需确认与求职方向的匹配度。',
    archived: false,
  },
  {
    id: 'boss-liangzi',
    company: '量资玄联科技有限公司',
    contacts: '张雅婷 · HR',
    position: '',
    salary: '',
    lastContact: '2026-10-27',
    followUp: '',
    status: 'sent',
    notes: '聊天列表明确显示“您的附件简历已发送给 Boss”。',
    archived: false,
  },
  {
    id: 'boss-weilegao',
    company: '唯乐高',
    contacts: '刘慧婷 · 招聘总监（10月27日）\n张女士 · HR（10月26日）',
    position: '',
    salary: '',
    lastContact: '2026-10-27',
    followUp: '',
    status: 'sent',
    notes: '两位联系人的记录均显示“对方已同意，您的附件简历已发送给对方”。按公司合并管理，联系人括号内为 2026 年列表显示日期。',
    archived: false,
  },
  {
    id: 'boss-muxin',
    company: '沐芯软件',
    contacts: '刘女士 · 人事经理',
    position: '',
    salary: '',
    lastContact: '2026-10-26',
    followUp: '',
    status: 'sent',
    notes: '聊天列表明确显示“您的附件简历已发送给 Boss”。',
    archived: false,
  },
  {
    id: 'boss-space',
    company: '北京智能空间信息科技',
    contacts: '张女士 · 人力行政主管',
    position: '',
    salary: '',
    lastContact: '2026-10-26',
    followUp: '',
    status: 'sent',
    notes: '聊天列表显示“对方已同意，您的附件简历已发送给对方”。',
    archived: false,
  },
  {
    id: 'boss-buting',
    company: '不停科技',
    contacts: '万先生 · 技术负责',
    position: '',
    salary: '',
    lastContact: '2026-10-26',
    followUp: '',
    status: 'sent',
    notes: '聊天列表显示“对方已同意，您的附件简历已发送给对方”。',
    archived: false,
  },
];

export const storageKey = 'starter.resume-applications.v1';

export function isApplication(value: unknown): value is Application {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  const strings = [
    'id', 'company', 'contacts', 'position', 'salary',
    'lastContact', 'followUp', 'status', 'notes',
  ];
  return strings.every((key) => typeof item[key] === 'string') &&
    typeof item.archived === 'boolean' &&
    Object.hasOwn(statuses, item.status as string);
}

export function readApplications(): { items: Application[]; error: string } {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === null) return { items: initialApplications, error: '' };
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed) || !parsed.every(isApplication)) {
      throw new Error('Invalid saved data');
    }
    return { items: parsed, error: '' };
  } catch {
    // Preserve unreadable saved data instead of silently overwriting it with seeds.
    return {
      items: initialApplications,
      error: '本地记录读取失败，当前展示初始记录。为保护原数据，暂时禁止修改；请先备份原始数据。',
    };
  }
}

export function todayInShanghai() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}
