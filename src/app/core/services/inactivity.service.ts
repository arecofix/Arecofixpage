import { Injectable, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class InactivityService {
  private readonly _isLocked = signal<boolean>(false);
  public readonly isLocked = this._isLocked.asReadonly();
  public isLocked$ = toObservable(this._isLocked);

  private activitySubscription?: Subscription;

  public startTracking() {
    // Disabled as per user request to remove lock screen
  }

  public lock() {
    this._isLocked.set(true);
  }

  public unlock() {
    this._isLocked.set(false);
  }

  public stopTracking() {
    if (this.activitySubscription) {
      this.activitySubscription.unsubscribe();
    }
  }
}
