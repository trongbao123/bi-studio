/** Tên biến `{{ten}}` dùng trong template prompt chuyện đời. */
export enum LifePromptVar {
  /** Narrator age. */
  Age = "age",
  /** Narrator gender. */
  Gender = "gender",
  /** Elder audience topic. */
  TopicGroup = "topicGroup",

  /** Biến `{{act}}` của template chuyện đời. */
  Act = "act",
  /** Biến `{{actCount}}` của template chuyện đời. */
  ActCount = "actCount",
  /** Biến `{{actLines}}` của template chuyện đời. */
  ActLines = "actLines",
  /** Biến `{{acts}}` của template chuyện đời. */
  Acts = "acts",
  /** Biến `{{antiRule}}` của template chuyện đời. */
  AntiRule = "antiRule",
  /** Biến `{{arc}}` của template chuyện đời. */
  Arc = "arc",
  /** Biến `{{audienceSection}}` của template chuyện đời. */
  AudienceSection = "audienceSection",
  /** Biến `{{avoidSection}}` của template chuyện đời. */
  AvoidSection = "avoidSection",
  /** Biến `{{bibleJson}}` của template chuyện đời. */
  BibleJson = "bibleJson",
  /** Biến `{{bibleSection}}` của template chuyện đời. */
  BibleSection = "bibleSection",
  /** Biến `{{bibleText}}` của template chuyện đời. */
  BibleText = "bibleText",
  /** Biến `{{body}}` của template chuyện đời. */
  Body = "body",
  /** Biến `{{bridgeMax}}` của template chuyện đời. */
  BridgeMax = "bridgeMax",
  /** Biến `{{bridgeMin}}` của template chuyện đời. */
  BridgeMin = "bridgeMin",
  /** Biến `{{brief}}` của template chuyện đời. */
  Brief = "brief",
  /** Biến `{{castRule}}` của template chuyện đời. */
  CastRule = "castRule",
  /** Biến `{{category}}` của template chuyện đời. */
  Category = "category",
  /** Biến `{{channel}}` của template chuyện đời. */
  Channel = "channel",
  /** Biến `{{channelBible}}` của template chuyện đời. */
  ChannelBible = "channelBible",
  /** Biến `{{channelTitle}}` của template chuyện đời. */
  ChannelTitle = "channelTitle",
  /** Biến `{{chapterTitle}}` của template chuyện đời. */
  ChapterTitle = "chapterTitle",
  /** Biến `{{characterLook}}` của template chuyện đời. */
  CharacterLook = "characterLook",
  /** Biến `{{chars}}` của template chuyện đời. */
  Chars = "chars",
  /** Biến `{{climax}}` của template chuyện đời. */
  Climax = "climax",
  /** Biến `{{climaxChoices}}` của template chuyện đời. */
  ClimaxChoices = "climaxChoices",
  /** Biến `{{climaxLabel}}` của template chuyện đời. */
  ClimaxLabel = "climaxLabel",
  /** Biến `{{climaxMechanism}}` của template chuyện đời. */
  ClimaxMechanism = "climaxMechanism",
  /** Biến `{{common}}` của template chuyện đời. */
  Common = "common",
  /** Biến `{{conflictAgent}}` của template chuyện đời. */
  ConflictAgent = "conflictAgent",
  /** Biến `{{conflictLabels}}` của template chuyện đời. */
  ConflictLabels = "conflictLabels",
  /** Biến `{{conflictLines}}` của template chuyện đời. */
  ConflictLines = "conflictLines",
  /** Biến `{{conflictList}}` của template chuyện đời. */
  ConflictList = "conflictList",
  /** Biến `{{confrontations}}` của template chuyện đời. */
  Confrontations = "confrontations",
  /** Biến `{{consequences}}` của template chuyện đời. */
  Consequences = "consequences",
  /** Biến `{{contentGroup}}` của template chuyện đời. */
  ContentGroup = "contentGroup",
  /** Biến `{{context}}` của template chuyện đời. */
  Context = "context",
  /** Biến `{{count}}` của template chuyện đời. */
  Count = "count",
  /** Biến `{{critique}}` của template chuyện đời. */
  Critique = "critique",
  /** Biến `{{detects}}` của template chuyện đời. */
  Detects = "detects",
  /** Biến `{{direction}}` của template chuyện đời. */
  Direction = "direction",
  /** Biến `{{directionBrief}}` của template chuyện đời. */
  DirectionBrief = "directionBrief",
  /** Biến `{{directionCount}}` của template chuyện đời. */
  DirectionCount = "directionCount",
  /** Biến `{{disqualifiers}}` của template chuyện đời. */
  Disqualifiers = "disqualifiers",
  /** Biến `{{emotion}}` của template chuyện đời. */
  Emotion = "emotion",
  /** Biến `{{endAt}}` của template chuyện đời. */
  EndAt = "endAt",
  /** Biến `{{endPara}}` của template chuyện đời. */
  EndPara = "endPara",
  /** Biến `{{ending}}` của template chuyện đời. */
  Ending = "ending",
  /** Trích đoạn mẫu kèm nguồn, chỉ dùng cho giọng kể. */
  Examples = "examples",
  /** Biến `{{excerpt}}` của template chuyện đời. */
  Excerpt = "excerpt",
  /** Biến `{{goal}}` của template chuyện đời. */
  Goal = "goal",
  /** Biến `{{groupChoices}}` của template chuyện đời. */
  GroupChoices = "groupChoices",
  /** Biến `{{groupLabel}}` của template chuyện đời. */
  GroupLabel = "groupLabel",
  /** Biến `{{groupList}}` của template chuyện đời. */
  GroupList = "groupList",
  /** Biến `{{groups}}` của template chuyện đời. */
  Groups = "groups",
  /** Biến `{{heading}}` của template chuyện đời. */
  Heading = "heading",
  /** Biến `{{hits}}` của template chuyện đời. */
  Hits = "hits",
  /** Biến `{{hookChars}}` của template chuyện đời. */
  HookChars = "hookChars",
  /** Biến `{{issues}}` của template chuyện đời. */
  Issues = "issues",
  /** Biến `{{label}}` của template chuyện đời. */
  Label = "label",
  /** Biến `{{labels}}` của template chuyện đời. */
  Labels = "labels",
  /** Biến `{{lastAct}}` của template chuyện đời. */
  LastAct = "lastAct",
  /** Biến `{{lastClimax}}` của template chuyện đời. */
  LastClimax = "lastClimax",
  /** Biến `{{lastGroup}}` của template chuyện đời. */
  LastGroup = "lastGroup",
  /** Biến `{{length}}` của template chuyện đời. */
  Length = "length",
  /** Biến `{{lesson}}` của template chuyện đời. */
  Lesson = "lesson",
  /** Biến `{{lines}}` của template chuyện đời. */
  Lines = "lines",
  /** Biến `{{logline}}` của template chuyện đời. */
  Logline = "logline",
  /** Biến `{{lookLine}}` của template chuyện đời. */
  LookLine = "lookLine",
  /** Biến `{{lookRule}}` của template chuyện đời. */
  LookRule = "lookRule",
  /** Biến `{{losers}}` của template chuyện đời. */
  Losers = "losers",
  /** Biến `{{max}}` của template chuyện đời. */
  Max = "max",
  /** Biến `{{maxChars}}` của template chuyện đời. */
  MaxChars = "maxChars",
  /** Biến `{{maxConfrontations}}` của template chuyện đời. */
  MaxConfrontations = "maxConfrontations",
  /** Biến `{{maxDirections}}` của template chuyện đời. */
  MaxDirections = "maxDirections",
  /** Biến `{{maxSeconds}}` của template chuyện đời. */
  MaxSeconds = "maxSeconds",
  /** Biến `{{maxWords}}` của template chuyện đời. */
  MaxWords = "maxWords",
  /** Biến `{{mechanismList}}` của template chuyện đời. */
  MechanismList = "mechanismList",
  /** Biến `{{mechanisms}}` của template chuyện đời. */
  Mechanisms = "mechanisms",
  /** Biến `{{median}}` của template chuyện đời. */
  Median = "median",
  /** Biến `{{min}}` của template chuyện đời. */
  Min = "min",
  /** Biến `{{minChars}}` của template chuyện đời. */
  MinChars = "minChars",
  /** Biến `{{minConfrontations}}` của template chuyện đời. */
  MinConfrontations = "minConfrontations",
  /** Biến `{{minMechanisms}}` của template chuyện đời. */
  MinMechanisms = "minMechanisms",
  /** Biến `{{minTwists}}` của template chuyện đời. */
  MinTwists = "minTwists",
  /** Biến `{{minutes}}` của template chuyện đời. */
  Minutes = "minutes",
  /** Biến `{{missing}}` của template chuyện đời. */
  Missing = "missing",
  /** Biến `{{motives}}` của template chuyện đời. */
  Motives = "motives",
  /** Biến `{{n}}` của template chuyện đời. */
  N = "n",
  /** Biến `{{narrator}}` của template chuyện đời. */
  Narrator = "narrator",
  /** Biến `{{narratorRule}}` của template chuyện đời. */
  NarratorRule = "narratorRule",
  /** Biến `{{objects}}` của template chuyện đời. */
  Objects = "objects",
  /** Danh sách tên được gọi trong phần mở. */
  Names = "names",
  /** Biến `{{openingWords}}` của template chuyện đời. */
  OpeningWords = "openingWords",
  /** Khối yêu cầu mở đầu theo kiểu được giao. */
  OpeningBlock = "openingBlock",
  /** Luật của kiểu mở được giao. */
  OpeningRule = "openingRule",
  /** Văn mẫu của kiểu mở được giao. */
  OpeningSample = "openingSample",
  /** Tên truyện ngắn có chủ đề, người dẫn đọc thay cho tiêu đề video. */
  StoryName = "storyName",
  /** Mẫu thân truyện và mời giữa truyện. */
  BodySample = "bodySample",
  /** Biến `{{outline}}` của template chuyện đời. */
  Outline = "outline",
  /** Biến `{{pacing}}` của template chuyện đời. */
  Pacing = "pacing",
  /** Biến `{{partWords}}` của template chuyện đời. */
  PartWords = "partWords",
  /** Biến `{{perScene}}` của template chuyện đời. */
  PerScene = "perScene",
  /** Biến `{{percent}}` của template chuyện đời. */
  Percent = "percent",
  /** Biến `{{phrase}}` của template chuyện đời. */
  Phrase = "phrase",
  /** Biến `{{phrases}}` của template chuyện đời. */
  Phrases = "phrases",
  /** Biến `{{planLine}}` của template chuyện đời. */
  PlanLine = "planLine",
  /** Biến `{{plot}}` của template chuyện đời. */
  Plot = "plot",
  /** Biến `{{preview}}` của template chuyện đời. */
  Preview = "preview",
  /** Biến `{{previous}}` của template chuyện đời. */
  Previous = "previous",
  /** Biến `{{previousIssues}}` của template chuyện đời. */
  PreviousIssues = "previousIssues",
  /** Biến `{{previousList}}` của template chuyện đời. */
  PreviousList = "previousList",
  /** Biến `{{priorityCount}}` của template chuyện đời. */
  PriorityCount = "priorityCount",
  /** Biến `{{promiseBlock}}` của template chuyện đời. */
  PromiseBlock = "promiseBlock",
  /** Biến `{{promiseLabel}}` của template chuyện đời. */
  PromiseLabel = "promiseLabel",
  /** Biến `{{promiseRule}}` của template chuyện đời. */
  PromiseRule = "promiseRule",
  /** Biến `{{promiseSection}}` của template chuyện đời. */
  PromiseSection = "promiseSection",
  /** Biến `{{protagonistAction}}` của template chuyện đời. */
  ProtagonistAction = "protagonistAction",
  /** Biến `{{referenceSection}}` của template chuyện đời. */
  ReferenceSection = "referenceSection",
  /** Biến `{{relicCount}}` của template chuyện đời. */
  RelicCount = "relicCount",
  /** Biến `{{relicMax}}` của template chuyện đời. */
  RelicMax = "relicMax",
  /** Biến `{{remaining}}` của template chuyện đời. */
  Remaining = "remaining",
  /** Biến `{{required}}` của template chuyện đời. */
  Required = "required",
  /** Biến `{{roles}}` của template chuyện đời. */
  Roles = "roles",
  /** Biến `{{rotationBlock}}` của template chuyện đời. */
  RotationBlock = "rotationBlock",
  /** Biến `{{rubric}}` của template chuyện đời. */
  Rubric = "rubric",
  /** Biến `{{rule}}` của template chuyện đời. */
  Rule = "rule",
  /** Biến `{{rules}}` của template chuyện đời. */
  Rules = "rules",
  /** Biến `{{scene}}` của template chuyện đời. */
  Scene = "scene",
  /** Biến `{{scoreMax}}` của template chuyện đời. */
  ScoreMax = "scoreMax",
  /** Biến `{{scoreMin}}` của template chuyện đời. */
  ScoreMin = "scoreMin",
  /** Biến `{{script}}` của template chuyện đời. */
  Script = "script",
  /** Biến `{{seconds}}` của template chuyện đời. */
  Seconds = "seconds",
  /** Biến `{{sharePercent}}` của template chuyện đời. */
  SharePercent = "sharePercent",
  /** Biến `{{shared}}` của template chuyện đời. */
  Shared = "shared",
  /** Biến `{{startAt}}` của template chuyện đời. */
  StartAt = "startAt",
  /** Biến `{{startPara}}` của template chuyện đời. */
  StartPara = "startPara",
  /** Biến `{{story}}` của template chuyện đời. */
  Story = "story",
  /** Biến `{{styleCompact}}` của template chuyện đời. */
  StyleCompact = "styleCompact",
  /** Biến `{{styleMaster}}` của template chuyện đời. */
  StyleMaster = "styleMaster",
  /** Biến `{{summary}}` của template chuyện đời. */
  Summary = "summary",
  /** Biến `{{target}}` của template chuyện đời. */
  Target = "target",
  /** Biến `{{targetScenes}}` của template chuyện đời. */
  TargetScenes = "targetScenes",
  /** Biến `{{targetWords}}` của template chuyện đời. */
  TargetWords = "targetWords",
  /** Biến `{{tasks}}` của template chuyện đời. */
  Tasks = "tasks",
  /** Biến `{{textRule}}` của template chuyện đời. */
  TextRule = "textRule",
  /** Biến `{{thumbHint}}` của template chuyện đời. */
  ThumbHint = "thumbHint",
  /** Biến `{{thumbLabel}}` của template chuyện đời. */
  ThumbLabel = "thumbLabel",
  /** Biến `{{thumbText}}` của template chuyện đời. */
  ThumbText = "thumbText",
  /** Biến `{{title}}` của template chuyện đời. */
  Title = "title",
  /** Biến `{{titleRule}}` của template chuyện đời. */
  TitleRule = "titleRule",
  /** Biến `{{total}}` của template chuyện đời. */
  Total = "total",
  /** Biến `{{tropeList}}` của template chuyện đời. */
  TropeList = "tropeList",
  /** Biến `{{tropes}}` của template chuyện đời. */
  Tropes = "tropes",
  /** Biến `{{turns}}` của template chuyện đời. */
  Turns = "turns",
  /** Biến `{{usedClimax}}` của template chuyện đời. */
  UsedClimax = "usedClimax",
  /** Biến `{{usedGroups}}` của template chuyện đời. */
  UsedGroups = "usedGroups",
  /** Biến `{{videoTitle}}` của template chuyện đời. */
  VideoTitle = "videoTitle",
  /** Biến `{{voice}}` của template chuyện đời. */
  Voice = "voice",
  /** Biến `{{winners}}` của template chuyện đời. */
  Winners = "winners",
  /** Số từ của cụm lặp ở đầu truyện. */
  Words = "words",
  /** Biến `{{written}}` của template chuyện đời. */
  Written = "written",
}
