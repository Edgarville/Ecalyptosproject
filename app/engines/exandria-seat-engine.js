
/* Exandria: district absolute-majority sweep, otherwise d'Hondt; national d'Hondt and a separate plurality bonus. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./elections.js'));else root.ExandriaSeats=factory(root.EdgarvilleElections);})(typeof globalThis!=='undefined'?globalThis:this,function(engine){
  'use strict';
  const sum=a=>a.reduce((s,v)=>s+v,0);
  function rules(input){
    if(!input)return null;
    const r={...input,special_districts:{...input.special_districts}};
    if(!Number.isSafeInteger(r.default_district_seats)||r.default_district_seats<1||!Number.isSafeInteger(r.national_seats)||r.national_seats<0||!Number.isSafeInteger(r.majority_bonus)||r.majority_bonus<0||Object.values(r.special_districts).some(v=>!Number.isSafeInteger(v)||v<1))throw new Error('Règles de sièges invalides.');
    return r;
  }
  function districtSeatCount(id,input){const r=rules(input);return r?(r.special_districts[id]??r.default_district_seats):0;}
  function boundaryTie(votes,counts){
    for(let i=0;i<votes.length;i++)if(votes[i]>0&&counts[i]>0)for(let j=0;j<votes.length;j++)if(i!==j&&votes[j]>0&&votes[i]*(counts[j]+1)===votes[j]*counts[i])return true;
    return false;
  }
  function district(row,context,input){
    if(!row||!input)return row;
    const count=districtSeatCount(row.id,input),hasNationalVotes=sum(context.national_votes)>0,complete=context.complete===true;
    const active=hasNationalVotes&&(row.total_votes>0||complete||row.reporting?.complete===true);
    const majorityIndex=active&&row.total_votes>0?row.votes.findIndex(v=>v>row.total_votes/2):-1;
    const seats=active?(majorityIndex>=0?context.party_ids.map((_,j)=>j===majorityIndex?count:0):engine.dhondt(row.votes,count,context.national_votes)):context.party_ids.map(()=>0);
    const locallyComplete=complete||row.reporting?.complete===true;
    const definitive=complete||locallyComplete&&row.total_votes>0&&(majorityIndex>=0||!boundaryTie(row.votes,seats));
    const status=!active?'pending':definitive?'final':'provisional';
    return {...row,seat_count:count,list_seat_count:count,seat_rule:'absolute_majority_else_dhondt',seat_method:!active?'pending':majorityIndex>=0?'absolute_majority':'dhondt',absolute_majority_sweep:majorityIndex>=0,absolute_majority_winner:majorityIndex>=0?context.party_ids[majorityIndex]:null,list_seats:seats,seats_pending:!active,seat_status:status};
  }
  function allocate(result,input){
    const r=rules(input);if(!r)return result;
    if(!Array.isArray(result.districts)||result.districts.length!==r.district_count)throw new Error('Le nombre de districts ne correspond pas aux règles de sièges.');
    const ids=result.party_ids,zero=()=>ids.map(()=>0),national=result.national.votes,hasVotes=sum(national)>0,complete=!result.reporting||result.reporting.complete===true;
    const context={party_ids:ids,national_votes:national,complete};result.districts=result.districts.map(row=>district(row,context,r));
    const districtQuota=sum(result.districts.map(d=>d.list_seat_count)),districtSeats=result.districts.reduce((out,d)=>out.map((v,j)=>v+d.list_seats[j]),zero());
    const nationalSeats=hasVotes?engine.dhondt(national,r.national_seats,national):zero(),bonus=zero();let winningIndex=-1;
    if(hasVotes){winningIndex=0;for(let j=1;j<ids.length;j++)if(national[j]>national[winningIndex])winningIndex=j;bonus[winningIndex]=r.majority_bonus;}
    const total=ids.map((_,j)=>districtSeats[j]+nationalSeats[j]+bonus[j]),chamber=districtQuota+r.national_seats+r.majority_bonus;
    if(chamber!==r.assembly_size||districtQuota!==r.district_seats)throw new Error('Total théorique des sièges incohérent.');
    const status=!hasVotes?'pending':complete?'final':'provisional';
    result.seat_rules=r;result.seats={districts:districtSeats,national50:nationalSeats,majority_bonus:bonus,total,total_count:sum(total),chamber_size:chamber,majority:Math.floor(chamber/2)+1,district_seat_count:districtQuota,national_seat_count:r.national_seats,bonus_seat_count:r.majority_bonus,bonus_winner:winningIndex<0?null:ids[winningIndex],bonus_status:status,status,unassigned_seats:chamber-sum(total)};
    result.national={...result.national,list_seats:nationalSeats,list_seat_count:r.national_seats,total_seats:total,seat_status:status,seats_pending:!hasVotes};
    if(result.reporting){result.reporting.unassigned_seats=chamber-sum(total);result.reporting.provisional_seats=!complete;}
    Object.assign(result.checks,{district_seat_quotas:result.districts.every(d=>sum(d.list_seats)===(d.seats_pending?0:d.list_seat_count)),national_seat_quota:sum(nationalSeats)===(hasVotes?r.national_seats:0),majority_bonus_quota:sum(bonus)===(hasVotes?r.majority_bonus:0),seat_totals:sum(total)<=chamber&&(!complete||!hasVotes||sum(total)===chamber)});
    if(Object.values(result.checks).some(v=>!v))throw new Error('Attribution de sièges incohérente.');return result;
  }
  return Object.freeze({rules,districtSeatCount,district,allocate,boundaryTie});
});

