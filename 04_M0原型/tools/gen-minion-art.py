# -*- coding: utf-8 -*-
"""
为 v1.2.0 八大种族 132 张新随从 + 2 张衍生随从（共 134 张）批量生图并打包 _minion-icons.json。
用法：
  1) 单张试跑（保留 ComfyUI）：python gen-minion-art.py --only summon_god_01_bael --keep-alive
  2) 全量断点续传生图（自动关停 ComfyUI）：python gen-minion-art.py --all
  3) 打包全部 PNG 为 256x256 WebP 写入 _minion-icons.json：python gen-minion-art.py --pack
"""
import argparse
import base64
import io
import json
import os
import sys
import time
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PROTO_ROOT = os.path.abspath(os.path.join(HERE, ".."))
PROJECT_ROOT = os.path.abspath(os.path.join(PROTO_ROOT, ".."))
SUMMONS_JSON = os.path.join(PROJECT_ROOT, "03_数据与原型", "data", "summons", "summons.json")
CARDS_MINION_JSON = os.path.join(PROJECT_ROOT, "03_数据与原型", "data", "cards", "minion.json")
PHOTO_ROOT = os.path.join(PROJECT_ROOT, "01_资料搜集", "photo", "随从")
ICONS_JSON = os.path.join(PROJECT_ROOT, "03_数据与原型", "参考", "_minion-icons.json")

GEN_DIR = r"C:\Users\10709\Desktop\AI\工作站调用\生图"
sys.path.insert(0, GEN_DIR)
import gen_qwen21 as gq  # noqa: E402

RACE_DIR = {
    "nature": "自然",
    "human": "人类英雄",
    "undead": "亡灵",
    "dragon": "龙族",
    "elemental": "元素",
    "demon": "恶魔",
    "demongod": "魔神",
}

STYLE_COMMON = (
    "高端暗黑奇幻卡牌角色头像特写，人物或魔物居于画面正中央，脸部与上半身清晰震撼，"
    "深邃暗黑雾霭背景铺满整张方形画布直至四角边缘，电影级质感，高精写实厚涂与微光粒子特效，"
    "不要裁剪成圆形外框，绝对不要出现任何汉字、英文字母、数字、印章、相框、白边或水印。"
)

RACE_LIGHTING = {
    "nature": "翠绿森林秘境微光，萤火孢子飘浮，冷翠边缘光。",
    "human": "史诗战甲金铁反光，冷蓝与暖金交织的英雄戏剧背光。",
    "undead": "幽紫与苍白灵魂冥火笼罩，阴森冷冽的亡灵霜雾轮廓光。",
    "dragon": "炽烈熔金与暗红龙焰余烬环绕，耀眼灼热的强对比逆光。",
    "elemental": "冰蓝与星辉奥术能量粒子奔涌，半透明灵体折射光晕。",
    "demon": "血红地狱烈焰与黑曜石焦烟背景，深红高对比恶魔边缘光。",
    "demongod": "暗黑黄金神殿祭坛微光，庄严黑金辉光与神魔威压气场，王者降临感。",
}

PROMPTS = {
    # ── 自然 (10) ──
    "summon_nature_sprout": "一株拟人化的魔法森林荆棘幼芽灵兽，翠绿嫩叶与带锋利木刺的藤蔓缠绕成灵动身躯，琥珀色大眼睛机警灵巧。",
    "summon_nature_wasp": "一只狰狞华丽的巨大森林毒刺黄蜂，墨绿与琥珀色几丁质甲壳闪烁金属光泽，半透明翅翼振动，尾针滴落翠绿毒液。",
    "summon_nature_bear": "一只憨厚又强壮的林间棕熊幼崽，毛皮间点缀着绿色苔藓与野花，怀中抱着一只渗出金色蜂蜜的蜂巢。",
    "summon_nature_dryad": "一位神秘唯美的森林花妖女仙，藤蔓与绽放的绯色奇花化作华美长发与纱衣，面容冷艳空灵，周围缠绕着迷离白雾。",
    "summon_nature_wolf": "一头威猛矫健的青色林间魔狼，全身披满青翠风纹毛皮，利爪如翡翠弯刀泛着寒光，金瞳凝视前方。",
    "summon_nature_treant": "一尊古老厚重的远古苍木树人守卫，龟裂树皮构成厚实护甲与粗壮肩甲，眼窝闪烁温润翠绿自然符文光。",
    "summon_nature_mandrake": "一株诡谲妖异的魔法曼陀罗毒花精怪，紫绿斑纹巨大花冠宛如冠冕，张开散发迷幻紫雾的锯齿花口，藤须舞动。",
    "summon_nature_druid": "一位苍老智慧的古藤大德鲁伊法师，身披树皮古藤法袍，鹿角权杖顶嵌翡翠晶石，长须如苔藓垂落，双眸蕴含森罗生机。",
    "summon_nature_stag": "一头圣洁高贵的林间翡翠雄鹿王，修长银白皮毛上浮现碧绿灵纹，头顶如水晶树枝般繁茂闪耀的巨大翡翠鹿角。",
    "summon_nature_worldtree": "巍峨神圣的世界树树灵核心化身，树冠根须交织成半身神像，金色与翠绿生命脉络在神木身躯上流淌。",

    # ── 人类英雄 (10) ──
    "summon_human_ranger": "一位冷峻敏捷的东方轻甲斥候游侠，墨绿兜帽遮半面，肩挎精细猎弓与羽箭，眼神锐利警觉。",
    "summon_human_swordsman": "一位潇洒不羁的古风蓝衫饮酒剑客，腰悬酒葫芦，俊朗面容带醉意笑意，单手横握出鞘青钢长剑。",
    "summon_human_appraiser": "一位聪慧机灵的年轻寻宝鉴宝学徒，佩戴单边黄铜放大镜与精致皮包，掌心捧着一枚微发光的古老金币与秘卷。",
    "summon_human_pikeman": "一位坚毅如山的精锐重装铁壁枪兵，身着磨痕斑斑的银灰板甲与厚重头盔，肩扛铁盾与长枪刃芒凛冽。",
    "summon_human_mulan": "英姿飒爽的中国巾帼英雄花木兰，身披红黑银鳞战甲与战袍，眉目坚毅英气逼人，手持长剑蓄势待发。",
    "summon_human_libai": "盛唐诗仙剑豪李白，一袭月白飘逸大袖长袍配玉冠，一手提青瓷酒樽一手青莲剑气萦绕，风流绝代。",
    "summon_human_joan": "圣洁炽烈的女武神圣女贞德，银白刻纹圣甲外披蓝金战旗披风，面容圣洁坚定，金色圣光在身后绽放，手执旗枪。",
    "summon_human_guanyu": "威震华夏的武圣关羽，丹凤眼卧蚕眉面如重枣，长须飘拂，绿袍金铠威风凛凛，手持青龙偃月刀刃寒光流转。",
    "summon_human_arthur": "传奇王者亚瑟王，金发王者面容戴白金王冠，披皇家蓝丝绒华丽板甲，手握散发神圣金芒的誓约胜利圣剑。",
    "summon_human_zhuge": "羽扇纶巾的名相诸葛亮，鹤氅星冠从容淡定，目光深邃如星辰，轻摇白羽扇，身周悬浮金色八卦阵光。",

    # ── 亡灵 (10) ──
    "summon_undead_skeleton": "一具散发幽蓝灵魂火的持剑复苏骷髅战士，苍白残破铁盔与肋骨清晰可见，眼窝燃着鬼火。",
    "summon_undead_ghoul": "一只面目狰狞伏身扑击的蚀骨食尸鬼，灰青干枯皮肤裂开森森白骨，利爪沾染暗绿尸毒。",
    "summon_undead_banshee": "一位幽怨凄厉的半透明哭嚎女妖幽魂，飘散银白长发遮面，双眸流淌冰蓝鬼泣光辉，虚幻魂袍随风猎猎。",
    "summon_undead_boneguard": "一尊高大威严的白骨重甲卫士，全身以苍白巨兽骨骸雕琢成盾甲，手执巨型骨盾与战戟，气势沉重。",
    "summon_undead_shade": "一位潜行于黑雾里的幽影亡灵刺客，黑紫斗篷遮住枯骨面容，只露一点寒芒与两把缭绕暗影的弯刃匕首。",
    "summon_undead_vampire": "一位高贵邪魅的暗夜血族伯爵，苍白俊美面孔配暗红礼服高领，血色双瞳冷傲，尖牙若隐若现，披风边缘化作蝙蝠暗影。",
    "summon_undead_abom": "一头庞大骇人的疫病缝合怪肉山怪物，粗犷针脚缝合强壮身躯，胸腹裂口闪烁幽绿毒疫光芒，重铁钩刺突出。",
    "summon_undead_lich": "一位至高寒霜巫妖领主，戴尖刺黑银法冠，华美破败法袍中浮现冰晶骨爪，双瞳与掌心涌动刺骨冰霜符文。",
    "summon_undead_dk": "一位堕落冰冷的符文死亡骑士，全覆式黑铁倒刺重铠，头盔缝隙燃起幽蓝冥焰，肩扛刻满死灵符文的魔剑。",
    "summon_undead_reaper": "至高无上的冥界死神化身，深邃兜帽下只有虚无黑洞与两点幽紫星芒，骸骨双手紧握散发死气的半月巨镰。",

    # ── 龙族 (10 + 幼雏 token) ──
    "summon_dragon_egg": "一枚硕大古朴的奇幻巨龙幼蛋，暗红与黑曜石纹路鳞壳紧实厚重，裂缝中透出炽热暖金生命光晕。",
    "summon_dragon_whelp_card": "一只傲娇凶猛的炽焰幼龙，暗红细密鳞片与金色腹甲，鼻孔喷出零星火花与浓烟，幼翼张开。",
    "summon_dragon_whelp": "一只刚刚破壳的可爱小雏龙，金红龙鳞亮晶晶，好奇又振奋地扇动小龙翼，嘴角闪烁微弱小火苗。",
    "summon_dragon_emerald": "一头优雅修长的翡翠林龙，通体覆盖翠绿宝石般反光鳞片与长须，鹿角状龙角生机勃勃，吐息翠光。",
    "summon_dragon_scale": "一头敦实如山的护鳞巨龙，浑身覆满比钢铁还厚的古铜暗金重型龙鳞与盾刺，眼神沉稳威武。",
    "summon_dragon_mirage": "一头如梦似幻的紫青幻影迷龙，双翼如流光水波般半透明折射虹彩，龙首神秘魅惑，令人难辨真假。",
    "summon_dragon_bronze": "一尊庄严古朴的青铜龙守卫，铸铜质感的古龙鳞甲刻有时光纹饰，黄金龙瞳威严深邃。",
    "summon_dragon_storm": "一头狂暴傲岸的狂雷翼龙，深蓝紫鳞甲间跳跃着炽白闪电弧光，翼膜宛如聚集雷云。",
    "summon_dragon_molten": "一头恐怖狂暴的熔岩毁灭巨龙，焦黑黑曜石甲壳裂痕间流淌滚烫炽白岩浆，龙口喷吐熔火浓烟。",
    "summon_dragon_chrono": "一头掌控时间维度的时光秘龙，银白星辰龙鳞围绕悬浮金色星环与流逝沙漏幻影，神圣玄奥。",
    "summon_dragon_emperor": "万龙朝宗的太古龙皇尊容，硕大金色龙角高耸如冠，赤金威严龙鳞燃烧不灭帝王神火，瞳孔如黄金太阳。",

    # ── 元素 (10) ──
    "summon_elem_spark": "一团灵动俏皮的跳跃火焰小精灵，炽橙金焰凝聚成生动的灵体剪影与璀璨大眼，火星四溅。",
    "summon_elem_spring": "一尊澄澈空灵的灵泉水元素精灵，纯净碧蓝水流构筑温润灵躯与飘带水波，水珠晶莹环绕。",
    "summon_elem_zephyr": "一缕自在灵动的轻语风精化身，青白半透明风暴气流汇聚出轻盈仙灵形态，银发似流风吹散。",
    "summon_elem_crag": "一尊厚重雄浑的磐石地灵巨人，粗犷巨岩拼合雄伟上身与宽阔巨肩，岩缝嵌着沉稳琥珀地脉晶核。",
    "summon_elem_arcane": "一尊纯粹高贵的奥术魔灵，紫蓝璀璨奥术光晕凝成无面神躯，身外旋转数道精巧发光的古代魔法几何符环。",
    "summon_elem_mist": "一尊冰清冷冽的寒霜雾灵，半透明冰晶核心裹着凛冽银白霜雾，头顶漂浮尖锐冰棱冠。",
    "summon_elem_magma": "一尊威势逼人的熔火巨像，黑曜石巨石身躯核心剧烈燃烧沸腾，岩浆不断自肩甲滴落炸裂。",
    "summon_elem_tempest": "一尊震怒咆哮的奔雷风暴元素领主，墨紫乌云凝成巨人半身，双眼喷射电芒，双臂缠绕狂暴闪电。",
    "summon_elem_astral": "一尊俯瞰星海的星界秘灵，人形剪影内宛如深邃宇宙星空，银河星云在半透明灵躯中流转发光。",
    "summon_elem_chaosking": "驾驭地水火风四象之力的混沌元素之王，身躯同时交织红焰、寒冰、雷电与岩铠，头顶皇冠悬浮四色魔晶。",

    # ── 恶魔 (10) ──
    "summon_demon_imp": "一只狡黠狂躁的矮小嗜血小鬼，暗红皮肉长着尖耳与弯弯羊角，咧嘴露尖牙，手握带火星的弯刃。",
    "summon_demon_succubus": "一位致命魅惑的暗紫幻惑魅魔女王，黑曜石犄角与漆黑蝠翼舒展，绝艳危险的眼眸散发紫红魅影灵光。",
    "summon_demon_hound": "一头凶残暴戾的三头地狱炼狱猎犬主首特写，焦黑裂皮下翻涌炽红烈火，尖牙滴落熔火涎水。",
    "summon_demon_thrall": "一名戴破碎铜镣铐的献祭恶魔奴仆，全身刻着发光的猩红血祭魔法符文，低首狂热而痛苦。",
    "summon_demon_guard": "一尊肌肉虬结的可怖地狱痛苦卫士，猩红肤色配黑铁尖刺战甲，巨掌缠绕带倒钩锁链与巨斧。",
    "summon_demon_pyre": "一名浴火重生的焚焰恶魔将军，黑曜石恶魔重铠裂出地狱烈焰光束，双角燃火威风凛凛。",
    "summon_demon_mentor": "一位诡谲阴沉的紫袍噬魂恶魔导师，白骨假面覆半面，指尖提着困住苍白亡魂的古铜幽暗灯笼。",
    "summon_demon_dread": "一位冷血阴谋的蝙蝠翼恐惧魔王，穿深红与乌金华丽战铠，修长尖耳与螺旋双角霸气十足，暗影爪凝聚紫黑冥球。",
    "summon_demon_pitlord": "一头巨大压迫感爆棚的深渊破坏领主，暗绿与焦黑厚皮巨魔身躯，獠牙狰狞，手持双刃裂地巨戟。",
    "summon_demon_emperor": "君临七层炼狱的至高炼狱魔皇，头戴熔金黑铁皇冠，巨大炎魔双角直指苍穹，身后展开燃烧地狱火的巨翼，气吞山河。",

    # ── 毒龙蛇侍 (62柱瓦拉克衍生) ──
    "summon_valac_viper": "一条色彩诡异骇人的魔法双头剧毒巨蛇，黑绿与紫金磷片闪烁寒光，两颗蛇首张口露毒牙，幽绿毒雾缭绕。",

    # ── 所罗门 72 柱魔神 ──
    "summon_god_01_bael": "所罗门第一柱魔神巴力（Bael），诡秘威严的异象神主特写：居中的人类王者戴煌煌金冠面孔刚毅，左右肩侧分别浮现威武猫首与暗金蟾蜍邪首幻影，披王室暗金红袍。",
    "summon_god_02_agares": "所罗门第二柱魔神阿加雷斯，面容苍老威严的白发公爵，身着暗金绣袍，手臂停留一只目光锐利的铁灰苍鹰，座下伏着一只张口露齿的巨型黑鳞鳄首。",
    "summon_god_03_vassago": "所罗门第三柱魔神瓦沙克，慈悲而神秘的银袍预言大君，双眼蒙着刺绣金纹丝绸，脑后悬浮发光的金色预言星象圆环。",
    "summon_god_04_samigina": "所罗门第四柱魔神萨米基纳，邪魅幽冥的深紫灵马魔神化身，戴银灰弯角冠冕，周围浮现呼应招魂之音的幽白魂火。",
    "summon_god_05_marbas": "所罗门第五柱魔神玛巴斯，雄壮威武的金鬃巨狮王魔神，身披锻造金属重甲护肩，双眸既狂野又蕴含医治与炼金奥秘光辉。",
    "summon_god_06_valefor": "所罗门第六柱魔神瓦莱福，诡异而敏捷的十尾暗金狮首魔盗神，披深紫盗贼斗篷，毛发宛如流动的黑金。",
    "summon_god_07_amon": "所罗门第七柱魔神亚蒙，黑曜石恶狼身躯融合烈焰吐息蛇尾要素，戴暗金王冠的夜鸦魔首双瞳如炉火，威压凛然。",
    "summon_god_08_barbatos": "所罗门第八柱魔神巴巴妥司，幽暗森林中的王族猎人魔神公爵，深绿锦绣披风与角冠配精工金弓，身畔仿佛有百兽灵影。",
    "summon_god_09_paimon": "所罗门第九柱魔神派蒙，至高骄傲的魔神之王，绝美俊朗如女相的威严面容，头戴镶满红宝石与明珠的华丽黄金三层王冠，披绣金沙漠帝王长袍。",
    "summon_god_10_buer": "所罗门第十柱魔神布耶尔，传奇星轮贤者魔神，威严雄狮头颅居中，四周环绕五条形如星轮辐条旋转的魔羊足灵阵，掌心绽放草药微光。",
    "summon_god_11_gusion": "所罗门第十一柱魔神古辛，深蓝与赤金法袍包裹的古老猿面先知公爵，面孔神圣庄严而深不可测，能洞悉过去未来。",
    "summon_god_12_sitri": "所罗门第十二柱魔神西迪，艳丽魅惑的魔神亲王，豹首威猛中透着贵气，展开一对色彩斑斓的炽天使华丽巨翼，华服生辉。",
    "summon_god_13_beleth": "所罗门第十三柱魔神贝雷特，狂怒威严的绯红魔王，苍白英俊面庞含威自怒，头顶戴双角金冠，身后隐约可见号角吹响的热烈战火。",
    "summon_god_14_leraje": "所罗门第十四柱魔神勒莱耶，身披翠绿幽暗皮甲的致命魔神弓手，兜帽下冷酷目光锐利，弓弦拉满散发腐败毒光的长箭。",
    "summon_god_15_eligos": "所罗门第十五柱魔神埃力格，高贵冷冽的圣殿黑暗骑士公爵，全身华丽黑金重甲，一手持金矛战旗，一手悬空托着神秘暗毒蛇影。",
    "summon_god_16_zepar": "所罗门第十六柱魔神桀派，身着深红华美骑士重甲的红铠大公，甲片泛起玫瑰绯红铜光，气质冷峻且散发出令人沉沦的魅力。",
    "summon_god_17_botis": "所罗门第十七柱魔神布提斯，手持锋利暗影宝剑的蝮蛇大公，人身双角长着锐利毒蛇獠牙，既可令仇敌冰释又可瞬间断首。",
    "summon_god_18_bathin": "所罗门第十八柱魔神巴钦，苍白骏马护腕的疾行大公，手持发光绿宝石药草与药剂，蛇尾幻影盘踞肩后，深谙瞬移与草药之道。",
    "summon_god_19_sallos": "所罗门第十九柱魔神塞列欧斯，优雅威严的白金骑士大公，头戴公爵流苏冠冕，气质温和英俊却穿黑金骑士胸甲。",
    "summon_god_20_purson": "所罗门第二十柱魔神普尔森，黑熊披风加身且手执烈焰毒蛇的黄金狮首国王，身后仿佛吹响战争铜号，揭示地下万千宝藏。",
    "summon_god_21_marax": "所罗门第二十一柱魔神莫拉克斯，沉稳渊博的赤金狂牛首大伯爵，双角刻着天文星座符文，身旁漂浮发光星盘与星象草药。",
    "summon_god_22_ipos": "所罗门第二十二柱魔神因波斯，天鹅羽翼与威严雄狮头颅交融的魔王伯爵，鹅足纹章护腕配天鹅圣羽与暗金披风，霸气奇异。",
    "summon_god_23_aim": "所罗门第二十三柱魔神艾尼，三首并立（毒蛇首、俊美戴双星冠人类男子首、猫咪邪首）的纵火大公，手中高举永不熄灭的圣火火把。",
    "summon_god_24_naberius": "所罗门第二十四柱魔神纳贝流士，身裹黑羽斗篷的三头冥界黑鹤魔神，通晓百家技艺，三双赤目冷幽如深渊宝石。",
    "summon_god_25_glasya": "所罗门第二十五柱魔神格剌希亚拉波斯，生有巨大鹰鹫魔翼的暗红狂犬首魔神统领，眼神残酷嗜血，掌控暗杀与隐身诅咒。",
    "summon_god_26_bune": "所罗门第二十六柱魔神布涅，庄严的黄金三首魔龙大公（犬首、狮鹫首与人类圣贤首共聚一身），掌管亡灵迁葬与滔天财富。",
    "summon_god_27_ronove": "所罗门第二十七柱魔神罗诺比，深紫色学者高领袍下的海怪面容大侯爵，手持象牙古书卷与金色法杖，通晓世间一切语言。",
    "summon_god_28_berith": "所罗门第二十八柱魔神比利士，穿绯红贵族长袍与精铁胸甲的炼金公爵，戴金色公爵王冠，擅长将凡铁点化为璀璨纯金。",
    "summon_god_29_astaroth": "所罗门第二十九柱魔神亚斯她录，阴森极美的绝代苍白堕天使魔神大公，头顶戴双角冥界黑冠，肩畔盘踞青绿剧毒小龙，气息绝毒深沉。",
    "summon_god_30_forneus": "所罗门第三十柱魔神弗内乌斯，幽深沧溟巨海蛇化身的智慧大侯爵，深海蓝金鳞甲间嵌满璀璨海珠，双瞳闪烁学识光辉。",
    "summon_god_31_foras": "所罗门第三十一柱魔神佛拉斯，健硕威猛如古老希腊哲学家与斗士结合的强壮魔神统领，能让人隐形与不朽，手持发光神草与宝石。",
    "summon_god_32_asmoday": "所罗门第三十二柱魔神阿斯莫德，七宗罪「色欲」及所罗门王神殿级大王，三头并立（牛头、冠冕人头、羊头），牛腿鹅掌配地狱喷火龙翼，无比恐怖霸气。",
    "summon_god_33_gaap": "所罗门第三十三柱魔神概布，身穿古埃及黑金大祭司战袍的蝠翼魔王亲王，身后浮现狂风与四座黄金幻象法阵，威严非凡。",
    "summon_god_34_furfur": "所罗门第三十四柱魔神弗尔弗尔，拥有巨大幽蓝天使魔翼与威严雄鹿头颅的暴风雨大伯爵，烈火尾迹中交织劈啪闪电。",
    "summon_god_35_marchosias": "所罗门第三十五柱魔神马可西亚斯，烈焰喷涌的雄猛黑狼大侯爵，背负巨大狮鹫黑羽战翼，尾若毒蛇摇曳，战意滔天。",
    "summon_god_36_stolas": "所罗门第三十六柱魔神斯托剌，身姿优雅极富神秘感的金冠幽夜猫头鹰魔神亲王，羽毛暗紫流金，双眼闪烁浩瀚星穹奥秘。",
    "summon_god_37_phenex": "所罗门第三十七柱魔神菲尼克斯，永生浴火涅槃的绝世暗金火凤凰大侯爵，神圣又妖异的红金羽毛燃出天籁圣音光辉。",
    "summon_god_38_halphas": "所罗门第三十八柱魔神哈帕斯，黑羽凛冽如战将的暗鸦魔王伯爵，身穿冷硬黑钢板甲，掌中握着微缩悬浮黑铁战争堡垒模型。",
    "summon_god_39_malphas": "所罗门第三十九柱魔神玛帕斯，冷傲黑暗的冥鸦魔神统领，黑袍下露出钢铁鹰喙面甲，擅用毁灭高塔法阵与偷盗破防魔眼。",
    "summon_god_40_raum": "所罗门第四十柱魔神劳姆，嗜宝又破坏城池的乌鸦魔王伯爵，黑金乌羽飘零，金瞳闪烁贪婪与毁灭威光。",
    "summon_god_41_focalor": "所罗门第四十一柱魔神佛卡洛，苍白俊美但阴冷的大海溺亡将军，肩负巨大狮鹫黑翼，周身风暴呼啸海水卷动，战意狂暴。",
    "summon_god_42_vepar": "所罗门第四十二柱魔神威沛，统治狂怒海洋人鱼与腐败海水的绝美冷酷妖娆海妖大公，发丝如黑海藻戴珊瑚冠，手握暗绿三叉戟。",
    "summon_god_43_sabnock": "所罗门第四十三柱魔神斯伯纳克，全副钢铁骑士甲胄的雄狮首大侯爵，眼神坚毅可摧，掌中闪烁生锈疫毒符文之锤。",
    "summon_god_44_shax": "所罗门第四十四柱魔神沙克斯，生着细长银喙与冷厉血瞳的黑鹳鸟魔神侯爵，精通夺取视野与窃取宝藏的暗黑魔法。",
    "summon_god_45_vine": "所罗门第四十五柱魔神拜恩，雄狮首魔王大君，手持暗红毒蛇化作的皇权魔鞭，通晓世间隐秘筑城与黑魔法。",
    "summon_god_46_bifrons": "所罗门第四十六柱魔神毕弗隆斯，鬼魅阴森的暗夜坟墓巫师伯爵，手持摇曳幽绿魂火的古老骷髅灯台，擅通晓星辰草石与操纵死者。",
    "summon_god_47_vual": "所罗门第四十七柱魔神化勒，通晓古埃及神语的异域黄金单峰驼面大公，戴金色法老饰边帽檐，声音深沉如洪钟。",
    "summon_god_48_haagenti": "所罗门第四十八柱魔神哈艮地，巨大双翼如黄金铁匠神牛般雄壮的炼金大统领，熔金牛角间漂浮贤者之石与神圣葡萄酒。",
    "summon_god_49_crocell": "所罗门第四十九柱魔神克罗塞尔，如深蓝堕落圣天使般温文尔雅却暗藏暴雪寒流的大公，身后悬浮神圣几何水环。",
    "summon_god_50_furcas": "所罗门第五十柱魔神弗尔卡斯，胡须如雪的长寿冷峻暗骑士大公，手持寒光烁烁的长柄青龙大矛，目蕴先知冷芒。",
    "summon_god_51_balam": "所罗门第五十一柱魔神巴拉姆，至高可怖的三头暴君魔王（公牛头、冠冕人头、绵羊头），巨蛇魔尾盘肩，手栖一只暗金猎鹰。",
    "summon_god_52_alloces": "所罗门第五十二柱魔神阿洛克，脸面泛红燃焰般的赤面雄狮大骑士公爵，烈焰双眸威慑全场，穿鲜红镀金战甲。",
    "summon_god_53_camio": "所罗门第五十三柱魔神盖因，手持烈火燃烧锐剑的暗黑画眉鸟精大统领，羽翼黑银相间，脚踩燃灰阵纹。",
    "summon_god_54_murmur": "所罗门第五十四柱魔神姆鲁姆鲁，头戴金红大公冠的冷冽军神大公爵，肩扛狮鹫战旗，精通死亡召唤与灵界乐律。",
    "summon_god_55_orobas": "所罗门第五十五柱魔神欧若博司，忠诚威严的黑鬃骏马魔神亲王，身着黑金华丽神袍，目光清澈刚直洞悉万物真伪。",
    "summon_god_56_gremory": "所罗门第五十六柱魔神格莫瑞，魅惑万方的绝美魔女公爵，白皙尊贵穿金缕沙漠华裳，腰佩精巧金带，眉目蕴含万种风情与宝藏秘密。",
    "summon_god_57_ose": "所罗门第五十七柱魔神欧塞，敏捷冷峻的雪豹首魔神统领，身披黑金刺客大氅，擅变幻万物形态并带来精神迷失。",
    "summon_god_58_amy": "所罗门第五十八柱魔神亚米，由烈日与炼狱黄金圣火凝聚成型的炽烈大统领，俊美神圣如炽热火焰神灵。",
    "summon_god_59_orias": "所罗门第五十九柱魔神欧里亚斯，雄狮首骑姿威武的大侯爵，黑鬃披金，右手握两条吐信盘绕的暗毒青蛇。",
    "summon_god_60_vapula": "所罗门第六十柱魔神瓦布拉，拥有一对巨大鹰鹫圣翼的雄狮首工艺与炼金大公，身畔飘浮发光的齿轮几何星徽。",
    "summon_god_61_zagan": "所罗门第六十一柱魔神萨甘，牛头生出璀璨狮鹫双翼的炼金狂王，可将水流点成醇酒、把铅铁炼为黄金，神威傲世。",
    "summon_god_62_valac": "所罗门第六十二柱魔神瓦拉克，生有纯白天使双翼却目光深邃狡黠的天使外貌恶魔统领，双手操控两条诡异毒蛇绕身。",
    "summon_god_63_andras": "所罗门第六十三柱魔神安德拉斯，极度危险疯狂的幽暗猫头鹰头天使大侯爵，手握滴血漆黑巨剑，双眸闪红专挑不和。",
    "summon_god_64_flauros": "所罗门第六十四柱魔神佛劳洛斯，狂傲炽烈的金钱花豹首魔神大公，红金双眸燃火，身旁烈焰升腾如焚灭敌阵。",
    "summon_god_65_andrealphus": "所罗门第六十五柱魔神安德雷斐斯，高傲华丽的蓝金孔雀魔神侯爵，头戴孔雀羽冠，尾羽散作星辰数学星图。",
    "summon_god_66_kimaris": "所罗门第六十六柱魔神锡蒙力，全身覆着黑金罗马战甲与暗红斗篷的铁血军神侯爵，气宇轩昂战无不胜。",
    "summon_god_67_amdusias": "所罗门第六十七柱魔神安度西亚斯，黑角如剑、鬃毛飞扬的暗黑独角兽大公，浑身散发出激昂撕裂金属与音乐风暴的气息。",
    "summon_god_68_belial": "所罗门第六十八柱魔神彼列，至邪至美的绝顶堕落魔王双生尊容，两位绝美光影与暗影天使共同簇拥金辉王座。",
    "summon_god_69_decarabia": "所罗门第六十九柱魔神丹卡拉比亚，诡奇深邃的神秘五角星眼大侯爵，暗金五芒星身躯中心睁开一只洞穿万象的玄奥宝石巨瞳，环绕幻鸟星光。",
    "summon_god_70_seere": "所罗门第七十柱魔神西尔，身着银白羽衣骑着有翼飞马的俊美光翼王子魔神，能瞬息跨越万里，带回世间遗失之物。",
    "summon_god_71_dantalion": "所罗门第七十一柱魔神丹他林，千面百态的玄奥心理大公爵，身着紫金神秘大袍，身后虚空隐现无数悲欢男女面具幻影，手中捧着人心古卷。",
    "summon_god_72_andromalius": "所罗门末席第七十二柱正义大伯爵安杜马利乌士，一袭深紫金色伯爵礼袍冷峻肃穆，右手紧握一条盘绕的长蛇，专惩恶徒盗贼、追回失宝。",
}


def load_targets():
    with open(SUMMONS_JSON, "r", encoding="utf-8") as f:
        sums = json.load(f)
    targets = []
    for s in sums:
        if s.get("kind") == "minion" and s.get("race") in RACE_DIR:
            targets.append(s)
    return targets


def png_path_of(s):
    rdir = RACE_DIR[s["race"]]
    return os.path.join(PHOTO_ROOT, rdir, f"{s['zh']}.png")


def build_prompt(s):
    sid = s["id"]
    race = s["race"]
    zh = s["zh"]
    core = PROMPTS.get(sid)
    if not core:
        core = f"奇幻史诗卡牌随从「{zh}」角色半身头像"
    return f"{core} {RACE_LIGHTING[race]} {STYLE_COMMON}"


def pack_icons():
    existing = {}
    if os.path.exists(ICONS_JSON):
        with open(ICONS_JSON, "r", encoding="utf-8") as f:
            existing = json.load(f)

    targets = load_targets()
    missing = []
    out = dict(existing)
    for s in targets:
        p = png_path_of(s)
        if not os.path.exists(p) or os.path.getsize(p) < 5000:
            missing.append((s["id"], p))
            continue
        with Image.open(p) as im:
            im = im.convert("RGBA")
            w, h = im.size
            if w != h:
                m = min(w, h)
                left = (w - m) // 2
                top = (h - m) // 2
                im = im.crop((left, top, left + m, top + m))
            im = im.resize((256, 256), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            im.save(buf, format="WEBP", quality=78, method=6)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            out[s["id"]] = "data:image/webp;base64," + b64

    if missing:
        print(f"[pack] 缺少 {len(missing)} 张原画：", missing[:10])
        sys.exit(1)

    with open(CARDS_MINION_JSON, "r", encoding="utf-8") as f:
        cards = json.load(f)
    card_ids = {c["id"] for c in cards}
    missing_cards = card_ids - set(out.keys())
    if missing_cards:
        print(f"[pack] 卡牌清单里仍缺少图标 ID：{sorted(missing_cards)[:10]}")
        sys.exit(1)

    ordered = {k: out[k] for k in sorted(out.keys())}
    tmp_path = ICONS_JSON + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(ordered, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp_path, ICONS_JSON)
    size_kb = os.path.getsize(ICONS_JSON) / 1024.0
    print(f"[pack] ✅ 已打包 {len(ordered)} 枚随从头像（含 142 张卡 + 2 衍生随从） -> {ICONS_JSON} ({size_kb:.1f} KB)")


def generate(targets, w=768, h=768, steps=30, cfg=1.0, force=False, keep_alive=False):
    todo = []
    for idx, s in enumerate(targets):
        p = png_path_of(s)
        if not force and os.path.exists(p) and os.path.getsize(p) > 10240:
            continue
        todo.append((idx, s, p))

    print(f"[gen] 目标总数={len(targets)}，跳过已有={len(targets) - len(todo)}，本次需生成={len(todo)}", flush=True)
    if not todo:
        return

    for race in RACE_DIR.values():
        os.makedirs(os.path.join(PHOTO_ROOT, race), exist_ok=True)

    if not gq.ensure_service_and_tunnel():
        print("[!] 无法连接工作站 ComfyUI，终止。", flush=True)
        sys.exit(1)

    t_all = time.time()
    try:
        for seq, (idx, s, target_png) in enumerate(todo, start=1):
            sid = s["id"]
            zh = s["zh"]
            race_zh = RACE_DIR[s["race"]]
            prompt = build_prompt(s)
            seed = 3100 + idx
            out_dir = os.path.dirname(target_png)
            t0 = time.time()
            r = gq.post("/prompt", {"prompt": gq.wf(prompt, w, h, seed, steps=steps, cfg=cfg, prefix=f"minion_{s['race']}")})
            pid = r["prompt_id"]
            while True:
                time.sleep(1.2)
                hh = gq.get("/history/" + pid)
                if pid in hh:
                    st = hh[pid].get("status", {})
                    if st.get("status_str") == "error":
                        print(f"[{seq}/{len(todo)}] {sid} ({race_zh}/{zh}) ERROR: {json.dumps(st, ensure_ascii=False)[:500]}", flush=True)
                        sys.exit(2)
                    outs = hh[pid]["outputs"]
                    imgs = [f for o in outs.values() for f in o.get("images", [])]
                    if not imgs:
                        print(f"[{seq}/{len(todo)}] {sid} NO OUTPUT", flush=True)
                        sys.exit(2)
                    saved = gq.download_image(imgs[0], out_dir, custom_name=zh)
                    dt = time.time() - t0
                    elapsed = time.time() - t_all
                    eta = (elapsed / seq) * (len(todo) - seq)
                    print(f"[{seq}/{len(todo)}] {sid} ({race_zh}/{zh}) -> {os.path.basename(saved)} ({dt:.1f}s, 预计剩余 {eta/60:.1f}m)", flush=True)
                    break
                if time.time() - t0 > 180:
                    print(f"[{seq}/{len(todo)}] {sid} TIMEOUT >180s", flush=True)
                    sys.exit(3)
        print(f"[gen] ✅ 本批 {len(todo)} 张全部完成，总耗时 {(time.time() - t_all)/60:.1f} 分钟", flush=True)
    finally:
        if not keep_alive:
            gq.stop_remote_comfy()
            print("[cleanup] 已自动关闭工作站 ComfyUI 释放显存与内存", flush=True)


def main():
    ap = argparse.ArgumentParser(description="生成 134 张非机械随从原画并打包 _minion-icons.json")
    ap.add_argument("--only", help="只生指定的随从 ID（逗号分隔）")
    ap.add_argument("--all", action="store_true", help="生成全部缺失随从原画")
    ap.add_argument("--pack", action="store_true", help="将 134 张 PNG 转 WebP 合并写入 _minion-icons.json")
    ap.add_argument("--w", type=int, default=768)
    ap.add_argument("--h", type=int, default=768)
    ap.add_argument("--steps", type=int, default=30)
    ap.add_argument("--cfg", type=float, default=1.0)
    ap.add_argument("--force", action="store_true", help="覆盖已存在 PNG")
    ap.add_argument("--keep-alive", action="store_true", help="生图后不关闭 ComfyUI（调试用）")
    args = ap.parse_args()

    if args.pack:
        pack_icons()
        return

    targets = load_targets()
    assert len(targets) == 134, f"期望 134 个非机械随从，实际 {len(targets)}"
    if args.only:
        want = {x.strip() for x in args.only.split(",") if x.strip()}
        targets = [s for s in targets if s["id"] in want]
        if not targets:
            print("未匹配到任何 --only ID")
            sys.exit(1)
    elif not args.all:
        ap.print_help()
        return

    generate(targets, w=args.w, h=args.h, steps=args.steps, cfg=args.cfg, force=args.force, keep_alive=args.keep_alive)


if __name__ == "__main__":
    main()
