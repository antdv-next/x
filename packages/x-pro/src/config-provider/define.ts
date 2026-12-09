import type { ConfigProviderProps } from "antdv-next/config-provider";
import type { CSSProperties } from "vue";

import type { XProLocale } from "../locale/types";
import type {
  MessageScrollerItem,
  MessageScrollerNavigation,
  MessageScrollerProps,
} from "../message-scroller/types";
import type { QuestionnaireProps } from "../questionnaire/types";
import type { ThinkingOrbProps } from "../thinking-orb/types";
import type {
  TodoListClassNamesType,
  TodoListProps,
  TodoListStylesType,
} from "../todo-list/types";

export interface MessageScrollerConfig {
  followThreshold?: number;
  smooth?: boolean;
  navigation?: MessageScrollerNavigation;
  items?: MessageScrollerItem[];
  itemSelector?: string;
  backToBottom?: boolean;
  class?: string;
  style?: CSSProperties;
  classes?:
    | Record<string, string>
    | ((info: { props: MessageScrollerProps }) => Record<string, string>);
  styles?:
    | Record<string, CSSProperties>
    | ((info: {
        props: MessageScrollerProps;
      }) => Record<string, CSSProperties>);
}

/**
 * TodoList 的包级默认配置。
 *
 * 刻意不含 `items`：每个实例各自的任务数据没有包级默认值的语义。
 */
export interface TodoListConfig extends Omit<
  TodoListProps,
  "items" | "prefixCls" | "rootClass"
> {
  class?: string;
  style?: CSSProperties;
  classes?: TodoListClassNamesType;
  styles?: TodoListStylesType;
}

export interface QuestionnaireConfig extends Pick<
  QuestionnaireProps,
  "allowRevision" | "disabled" | "dismissible" | "classes" | "styles"
> {
  class?: string;
  style?: CSSProperties;
}

/**
 * ThinkingOrb 的包级默认配置。
 *
 * 刻意不含 `activity` 与 `paused`：它们是每个实例各自的运行时状态。
 */
export interface ThinkingOrbConfig extends Pick<
  ThinkingOrbProps,
  "size" | "speed"
> {
  class?: string;
  style?: CSSProperties;
}

export interface XProConfigContextProps {
  questionnaire?: QuestionnaireConfig;
  messageScroller?: MessageScrollerConfig;
  todoList?: TodoListConfig;
  thinkingOrb?: ThinkingOrbConfig;
}

export const X_PRO_CONFIG_KEYS = [
  "messageScroller",
  "todoList",
  "questionnaire",
  "thinkingOrb",
] as const satisfies readonly (keyof XProConfigContextProps)[];

export interface XProProviderProps
  extends Omit<ConfigProviderProps, "locale">, XProConfigContextProps {
  locale?: XProLocale;
}

export interface XProProviderSlots {
  renderEmpty?: NonNullable<ConfigProviderProps["renderEmpty"]>;
  transformCellText?: NonNullable<ConfigProviderProps["transformCellText"]>;
  default?: () => any;
  [key: string]: any;
}

export type XProProviderEmits = Record<string, any>;
