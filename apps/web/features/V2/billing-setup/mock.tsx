// 支払い方法を登録する /billing-setup の下絵（K-2010）。状態は 3 段の流れの各段と各見え方（決める人 2026-12-27：押したら次の段へ実際に進む）。
//   どの入口も入れ物 flow.tsx の最初の値を変えた物：開いた所から先は、押して次の段へ進める・戻れる
import type { V2Screen } from "@/features/V2/types";
import { BillingSetupFlow, type BillingSetupInit } from "./flow";
import { BILLING_SETUP, BILLING_SETUP_CARD, BILLING_SETUP_CARD_BUSY, BILLING_SETUP_CARD_OK } from "./sample";
import { BILLING_SETUP_CARD_WRONG, BILLING_SETUP_CONFIRM, BILLING_SETUP_CONFIRM_INVOICE } from "./sample";
import { BILLING_SETUP_CONTACT, BILLING_SETUP_CONTACT_WRONG, BILLING_SETUP_DECLINED } from "./sample";
import { BILLING_SETUP_NOT_READY } from "./sample";
import { BILLING_SETUP_DONE, BILLING_SETUP_INVOICE, BILLING_SETUP_INVOICE_CHOSEN } from "./sample";

/** 状態 1 つ：key を入れ物の key にも渡す（状態を切り替えたら、持っている値を最初の値に戻す） */
const state = (key: string, label: string, init: BillingSetupInit) => ({
  key,
  label,
  render: () => <BillingSetupFlow key={key} init={init} />,
});

export const SCREEN: V2Screen = {
  id: "billing-setup",
  frame: "outside",
  crumbs: [],
  states: [
    state("default", "1 プランを選ぶ：おすすめのプランが最初から選んである・支払い方法はカード", BILLING_SETUP),
    state(
      "invoice-chosen",
      "1 請求書払いを選んだ（主ボタンが「請求書の宛先へ進む」に変わる）",
      BILLING_SETUP_INVOICE_CHOSEN,
    ),
    state("not-ready", "1 カードの用意がまだ無い環境（カードは「準備中」・請求書払いだけ）", BILLING_SETUP_NOT_READY),
    state("card", "2 カードを登録：何も入れていない（欄はこの画面の中・Kaname の欄）", BILLING_SETUP_CARD),
    state(
      "card-error",
      "2 入力の誤り（番号の桁が足りない・期限切れ・コードが短い・名義が空）",
      BILLING_SETUP_CARD_WRONG,
    ),
    state("card-busy", "2 登録中（この入口は登録中のまま止めてある）", BILLING_SETUP_CARD_BUSY),
    state("declined", "2 カード会社に断られた（もう一度登録する・請求書払いにする）", BILLING_SETUP_DECLINED),
    state("card-ok", "2 カードを登録できた（確認へ進む・別のカードにする）", BILLING_SETUP_CARD_OK),
    state("invoice-contact", "2 請求書払い：請求書の宛先を確かめる（カードの登録は飛ばす）", BILLING_SETUP_CONTACT),
    state(
      "invoice-contact-error",
      "2 請求書の宛先の入力の誤り（宛名が空・メールの形が違う）",
      BILLING_SETUP_CONTACT_WRONG,
    ),
    state("confirm", "3 確認（カード）：プラン・金額・支払い方法・次の請求日 →「確定する」", BILLING_SETUP_CONFIRM),
    state("confirm-invoice", "3 確認（請求書払い）：宛先つき →「確定する」", BILLING_SETUP_CONFIRM_INVOICE),
    state("done", "カードでの支払いにした：チケットの画面へ進む・プランと支払いへ戻る", BILLING_SETUP_DONE),
    state("invoice", "請求書払いにした", BILLING_SETUP_INVOICE),
  ],
};
