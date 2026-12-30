import { _decorator } from 'cc';
import { UIBase } from '../Core/UIBase';
import { battleScreenId, levelSelectId } from './LevelSelectUI';

const { ccclass } = _decorator;

@ccclass('BattleScreenUI')
export class BattleScreenUI extends UIBase {
    initialize() { this.attach(battleScreenId); }

    protected onOpened() {
        this.close(levelSelectId);
    }
}
